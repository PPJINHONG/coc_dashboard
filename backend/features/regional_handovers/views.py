from datetime import timedelta

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.avatars import with_avatars
from core.roles import CanWrite, can_modify_owned_record, display_name, is_report_reader, record_activity
from reporting.history import capture_history
from reporting.months import request_month
from reporting.services import bump, check_record_version, lock_state, record_log

from .images import image_file_response, validated_image_upload
from .models import RegionalHandover, RegionalHandoverImage
from .serializers import (
    RegionalHandoverImageSerializer, RegionalHandoverSerializer, referenced_image_ids, referenced_images,
)


MAX_IMAGES = 10

def handover_queryset():
    return RegionalHandover.objects.select_related("author").prefetch_related("images")


def content_image_ids(serializer):
    return serializer.context.get("content_image_ids", [])


def resolve_images(user, ids, handover=None):
    ids = list(dict.fromkeys(ids))
    if len(ids) > MAX_IMAGES:
        raise ValidationError({"content_html": [f"이미지는 {MAX_IMAGES}개까지 넣을 수 있습니다."]})
    found = {image.pk: image for image in RegionalHandoverImage.objects.filter(pk__in=ids)}
    resolved = []
    for image_id in ids:
        image = found.get(image_id)
        if image is None:
            raise ValidationError({"content_html": ["본문 이미지가 존재하지 않습니다."]})
        existing = handover is not None and image.handover_id == handover.pk
        fresh = image.handover_id is None and image.uploader_id == user.pk
        if not existing and not fresh:
            raise ValidationError({"content_html": ["직접 업로드했거나 이 핸드오버에 첨부된 이미지만 사용할 수 있습니다."]})
        resolved.append(image)
    return resolved


def attach_images(handover, images):
    # 다른 편집 창에서 같은 이미지를 다시 저장할 수 있도록 기존 연결을 보관합니다.
    for image in images:
        if image.handover_id != handover.pk:
            image.handover = handover
            image.save(update_fields=["handover"])


def handover_snapshot(handover):
    return {
        "id": handover.pk,
        "region": handover.region,
        "priority": handover.priority,
        "status": handover.status,
        "category": handover.category,
        "month": handover.effective_month.strftime("%Y-%m"),
        "handover_date": handover.effective_date.isoformat(),
        "title": handover.title,
        "report_headline": handover.report_headline,
        "content_html": handover.content_html,
        "author_name": handover.author_name,
        "author_username": handover.author_username,
        "created_at": handover.created_at.isoformat(),
        "image_ids": [image.pk for image in referenced_images(handover)],
    }


def serialize_rows(rows, request):
    data = RegionalHandoverSerializer(rows, many=True, context={"request": request}).data
    return with_avatars(request, rows, data)


def serialize(handover, request):
    return serialize_rows([handover], request)[0]


def input_data(request):
    values = request.data.copy()
    values.pop("revision", None)
    values.pop("expected_updated_at", None)
    return values


@method_decorator(csrf_protect, name="dispatch")
class RegionalHandoverListCreateView(APIView):
    permission_classes = [CanWrite]

    @transaction.atomic
    def get(self, request):
        state = lock_state()
        rows = handover_queryset()
        region = request.query_params.get("region")
        if region:
            if region not in dict(RegionalHandover.REGION_CHOICES):
                raise ValidationError({"region": ["권역은 KR, EU, NA 중에서 선택하세요."]})
            rows = rows.filter(region=region)
        if is_report_reader(request.user):
            rows = rows.for_month(request_month(request)).filter(priority="high")
            return Response({
                "revision": state.revision,
                "rows": list(rows.values("id", "region", "priority", "title", "report_headline")),
            })
        if "month" in request.query_params:
            rows = rows.for_month(request_month(request))
        return Response({
            "revision": state.revision,
            "rows": serialize_rows(rows, request),
        })

    @transaction.atomic
    def post(self, request):
        state = lock_state()
        serializer = RegionalHandoverSerializer(data=input_data(request), context={"request": request})
        serializer.is_valid(raise_exception=True)
        images = resolve_images(request.user, content_image_ids(serializer))
        capture_history(request, "regional_handovers")
        handover = serializer.save(
            author=request.user,
            author_name=display_name(request.user),
            author_username=request.user.username,
        )
        attach_images(handover, images)
        handover = handover_queryset().get(pk=handover.pk)
        after = handover_snapshot(handover)
        bump(state)
        record_log(request, "regional_handovers", "create", f"핸드오버 등록 · {handover.title}", after=after, month=handover.effective_month)
        record_activity(
            request, "create", f"권역별 핸드오버 #{handover.pk} 등록: {handover.title}",
            "regional_handover", handover.pk, after=after,
        )
        return Response({"revision": state.revision, "row": serialize(handover, request)}, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class RegionalHandoverDetailView(APIView):
    permission_classes = [CanWrite]

    def get_handover(self, pk, lock=False):
        rows = handover_queryset()
        if lock:
            rows = rows.select_for_update(of=("self",))
        return get_object_or_404(rows, pk=pk)

    def get(self, request, pk):
        return Response(serialize(self.get_handover(pk), request))

    @transaction.atomic
    def patch(self, request, pk):
        state = lock_state()
        handover = self.get_handover(pk, lock=True)
        if not can_modify_owned_record(request.user, handover.author_id):
            raise PermissionDenied("작성자 또는 관리자만 핸드오버를 수정할 수 있습니다.")
        before = handover_snapshot(handover)
        serializer = RegionalHandoverSerializer(
            handover, data=input_data(request), partial=True, context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        images = None
        if "content_html" in request.data:
            images = resolve_images(request.user, content_image_ids(serializer), handover=handover)
        capture_history(request, "regional_handovers")
        handover = serializer.save()
        if images is not None:
            attach_images(handover, images)
        handover = handover_queryset().get(pk=handover.pk)
        after = handover_snapshot(handover)
        bump(state)
        record_log(request, "regional_handovers", "update", f"핸드오버 수정 · {handover.title}", before=before, after=after, month=handover.effective_month)
        record_activity(
            request, "update", f"권역별 핸드오버 #{handover.pk} 수정: {handover.title}",
            "regional_handover", handover.pk, before=before, after=after,
        )
        return Response({"revision": state.revision, "row": serialize(handover, request)})

    @transaction.atomic
    def delete(self, request, pk):
        state = lock_state()
        handover = self.get_handover(pk, lock=True)
        if not can_modify_owned_record(request.user, handover.author_id):
            raise PermissionDenied("작성자 또는 관리자만 핸드오버를 삭제할 수 있습니다.")
        check_record_version(request, 'regional_handovers', handover, legacy_state=state)
        before = handover_snapshot(handover)
        title = handover.title
        capture_history(request, "regional_handovers")
        handover.delete()
        bump(state)
        record_log(request, "regional_handovers", "delete", f"핸드오버 삭제 · {title}", before=before, month=handover.effective_month)
        record_activity(
            request, "delete", f"권역별 핸드오버 #{pk} 삭제: {title}",
            "regional_handover", pk, before=before,
        )
        return Response({"revision": state.revision})


@method_decorator(csrf_protect, name="dispatch")
class ImageUploadView(APIView):
    permission_classes = [CanWrite]
    parser_classes = [MultiPartParser, FormParser]

    @transaction.atomic
    def post(self, request):
        upload = validated_image_upload(request.FILES.get("file"))

        cutoff = timezone.now() - timedelta(days=1)
        lock_state()
        for orphan in RegionalHandoverImage.objects.filter(
            uploader=request.user, handover__isnull=True, created_at__lt=cutoff,
        ):
            record_log(request, "regional_handovers", "delete", "핸드오버 미첨부 이미지 정리",
                       before={"id": orphan.pk, "original_name": orphan.original_name})
            orphan.delete()
        image = RegionalHandoverImage.objects.create(
            uploader=request.user,
            file=upload,
            original_name=upload.name[:255],
        )
        record_log(request, "regional_handovers", "create", "핸드오버 이미지 업로드", after={"id": image.pk, "original_name": image.original_name})
        return Response(RegionalHandoverImageSerializer(image).data, status=status.HTTP_201_CREATED)


class ImageServeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        image = get_object_or_404(RegionalHandoverImage.objects.select_related("handover"), pk=pk)
        if image.handover_id is None:
            if image.uploader_id != request.user.pk:
                raise Http404
        elif image.pk not in referenced_image_ids(image.handover):
            raise Http404
        return image_file_response(image)
