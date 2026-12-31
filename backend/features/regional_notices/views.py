from datetime import datetime, timedelta
import json
from uuid import uuid4

from django.core.files.storage import default_storage
from django.http import FileResponse, Http404
from django.db import transaction
from django.db.models import CharField, Exists, OuterRef, Q, Subquery
from django.db.models.functions import Cast
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.upload_images import validate_image_upload
from core.models import UserActivity
from core.avatars import with_avatars
from core.roles import CanWrite, display_name, record_activity
from reporting.history import capture_history
from reporting.months import request_month
from reporting.permissions import ReportingPermission
from reporting.services import bump, check_record_version, lock_state, record_log

from .models import NOTICE_COUNTRIES, RegionalNotice
from .related import RELATED_FIELDS, add_related_items, related_rows
from .serializers import RegionalNoticeSerializer


def notice_queryset(user):
    # 계정 연결이 없는 기존 공지는 등록 이력의 계정으로 작성자를 확인합니다.
    registration = UserActivity.objects.filter(
        action="create",
        target_type="regional_notice",
        target_id=Cast(OuterRef("pk"), CharField()),
    )
    return RegionalNotice.objects.select_related("region").annotate(
        legacy_author_match=Exists(registration.filter(user_id=user.pk)),
        created_at=Subquery(registration.order_by("created_at").values("created_at")[:1]),
    )


def notice_month(scheduled_at):
    return timezone.localtime(scheduled_at).date().replace(day=1)


def notice_snapshot(notice):
    return {
        "id": notice.pk,
        "month": notice.period_month.strftime("%Y-%m"),
        "region": notice.region_id,
        "region_name": notice.region_name,
        "country_code": notice.country,
        "scheduled_at": notice.scheduled_at.isoformat(),
        "scheduled_end_at": notice.scheduled_end_at.isoformat() if notice.scheduled_end_at else None,
        "title": notice.title,
        "content": notice.content,
        "category": notice.category,
        "author": notice.author,
        "attachments": notice.attachments,
        **{field: getattr(notice, field) for field in RELATED_FIELDS.values()},
        "related_url": notice.related_url,
    }


def serialize_rows(rows, request):
    data = RegionalNoticeSerializer(rows, many=True, context={"request": request}).data
    add_related_items(data, request.user.is_authenticated)
    return with_avatars(request, rows, data, author_key="author_user_id")


def serialize(notice, request):
    return serialize_rows([notice], request)[0]


def input_data(request):
    if request.content_type.startswith("multipart/form-data"):
        try:
            values = json.loads(request.data.get("payload", "{}"))
        except (ValueError, TypeError):
            raise ValidationError("공지 입력값을 확인하세요.")
        if not isinstance(values, dict):
            raise ValidationError("공지 입력값을 확인하세요.")
    else:
        values = request.data.copy()
    values.pop("revision", None)
    values.pop("expected_updated_at", None)
    return values


def attachment_values(request, validated, notice=None):
    files = request.FILES.getlist("files")
    uploads = request.FILES.getlist("inline_files")
    removed = set(request.POST.getlist("remove_files"))
    kept = [item for item in (notice.attachments if notice else []) if item["id"] not in removed]
    content = validated.get("content", notice.content if notice else "")
    positions = validated.pop("inline_images", None)
    pending = [(file, {}) for file in files]
    if positions is not None:
        existing = {item["id"]: item for item in kept if "offset" in item}
        kept = [item for item in kept if "offset" not in item]
        last = 0
        for order, position in enumerate(positions):
            offset = position["offset"]
            if not last <= offset <= len(content):
                raise ValidationError({"content": "본문 이미지 위치를 확인하세요."})
            last = offset
            metadata = {"offset": offset, "order": order}
            if "id" in position:
                item = existing.pop(position["id"], None)
                if not item:
                    raise ValidationError({"content": "기존 본문 이미지를 확인하세요."})
                kept.append({**item, **metadata})
            elif uploads:
                upload = uploads.pop(0)
                pending.append((upload, {**metadata, "mime": validate_image_upload(upload)}))
            else:
                raise ValidationError({"content": "본문 이미지 파일이 누락되었습니다."})
    if uploads:
        raise ValidationError({"content": "본문 이미지 위치가 누락되었습니다."})
    if not content.strip() and not (positions or any("offset" in item for item in kept)):
        raise ValidationError({"content": "작업 내용을 입력하세요."})
    if len(pending) + len(kept) > 10 or sum(file.size for file, _ in pending) > 20 * 1024 * 1024:
        raise ValidationError({"files": "첨부는 최대 10개, 한 번에 총 20MB까지 가능합니다."})
    for file, metadata in pending:
        key = uuid4().hex
        default_storage.save(f"notices/{key}", file)
        kept.append({"id": key, "name": file.name, "size": file.size, **metadata})
    return kept


class NoticeRelatedOptionsView(APIView):
    permission_classes = [CanWrite]

    def get(self, request):
        month = request_month(request)
        items = [item for kind in RELATED_FIELDS for item in related_rows(kind, month=month)]
        return Response(sorted(items, key=lambda item: (item["date"], item["id"]), reverse=True))


class NoticeDownloadView(APIView):
    permission_classes = [ReportingPermission]

    def get(self, request, pk, key):
        notice = get_object_or_404(RegionalNotice, pk=pk)
        item = next((entry for entry in notice.attachments if entry["id"] == key), None)
        if not item:
            raise Http404
        try:
            stream = default_storage.open(f"notices/{key}", "rb")
        except FileNotFoundError:
            raise Http404
        mime = item.get("mime")
        response = FileResponse(stream, as_attachment=not mime, filename=item["name"], content_type=mime or "application/octet-stream")
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        return response


@method_decorator(csrf_protect, name="dispatch")
class RegionalNoticeListCreateView(APIView):
    permission_classes = [ReportingPermission]

    def get_permissions(self):
        if self.request.method == "POST":
            return [CanWrite()]
        return super().get_permissions()

    def get(self, request):
        month = request_month(request)
        rows = notice_queryset(request.user)
        if request.query_params.get("calendar") == "1":
            # 월 경계의 주 전체와 해외 시간대의 날짜 차이를 포함합니다.
            start = timezone.make_aware(datetime.combine(month, datetime.min.time()))
            following = (start + timedelta(days=32)).replace(day=1)
            lower = start - timedelta(days=7)
            rows = rows.filter(scheduled_at__lt=following + timedelta(days=7)).filter(
                Q(scheduled_at__gte=lower) | Q(scheduled_end_at__gte=lower)
            )
        else:
            rows = rows.filter(period_month=month)
        country = request.query_params.get("country")
        if country:
            if country not in NOTICE_COUNTRIES:
                raise ValidationError({"country": "리전은 공통, KR, NA, EU 중에서 선택하세요."})
            rows = rows.filter(Q(country_code=country) | Q(region__country_code=country))
        return Response(serialize_rows(rows, request))

    @transaction.atomic
    def post(self, request):
        state = lock_state()
        serializer = RegionalNoticeSerializer(data=input_data(request), context={"request": request})
        serializer.is_valid(raise_exception=True)
        capture_history(request, "regional_notices")
        notice = serializer.save(
            period_month=notice_month(serializer.validated_data["scheduled_at"]),
            author=display_name(request.user),
            author_user=request.user,
            attachments=attachment_values(request, serializer.validated_data),
        )
        notice = notice_queryset(request.user).get(pk=notice.pk)
        after = notice_snapshot(notice)
        bump(state)
        record_log(request, "regional_notices", "create", f"작업 공지 등록 · {notice.title}", after=after, month=notice.period_month)
        activity = record_activity(request, "create", f"권역별 작업 공지 #{notice.pk} 등록: {notice.title}", "regional_notice", notice.pk, after=after)
        notice.created_at = activity.created_at
        return Response({"revision": state.revision, "row": serialize(notice, request)}, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class RegionalNoticeDetailView(APIView):
    permission_classes = [ReportingPermission]

    def get_permissions(self):
        if self.request.method == "DELETE":
            return [CanWrite()]
        return super().get_permissions()

    def get_notice(self, pk, lock=False):
        rows = notice_queryset(self.request.user)
        if lock:
            rows = rows.select_for_update(of=("self",))
        return get_object_or_404(rows, pk=pk)

    def get(self, request, pk):
        return Response(serialize(self.get_notice(pk), request))

    @transaction.atomic
    def patch(self, request, pk):
        state = lock_state()
        notice = self.get_notice(pk, lock=True)
        before = notice_snapshot(notice)
        serializer = RegionalNoticeSerializer(
            notice,
            data=input_data(request),
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        scheduled_at = serializer.validated_data.get("scheduled_at", notice.scheduled_at)
        capture_history(request, "regional_notices")
        notice = serializer.save(period_month=notice_month(scheduled_at), attachments=attachment_values(request, serializer.validated_data, notice))
        notice = notice_queryset(request.user).get(pk=notice.pk)
        after = notice_snapshot(notice)
        bump(state)
        record_log(request, "regional_notices", "update", f"작업 공지 수정 · {notice.title}", before=before, after=after, month=notice.period_month)
        record_activity(request, "update", f"권역별 작업 공지 #{notice.pk} 수정: {notice.title}", "regional_notice", notice.pk, before=before, after=after)
        return Response({"revision": state.revision, "row": serialize(notice, request)})

    @transaction.atomic
    def delete(self, request, pk):
        state = lock_state()
        notice = self.get_notice(pk, lock=True)
        if not notice.can_delete(request.user):
            raise PermissionDenied("작성자 또는 관리자만 작업 공지를 삭제할 수 있습니다.")
        check_record_version(request, 'regional_notices', notice, legacy_state=state)
        before = notice_snapshot(notice)
        month = notice.period_month
        title = notice.title
        capture_history(request, "regional_notices")
        notice.delete()
        bump(state)
        record_log(request, "regional_notices", "delete", f"작업 공지 삭제 · {title}", before=before, month=month)
        record_activity(request, "delete", f"권역별 작업 공지 #{pk} 삭제: {title}", "regional_notice", pk, before=before)
        return Response({"revision": state.revision})
