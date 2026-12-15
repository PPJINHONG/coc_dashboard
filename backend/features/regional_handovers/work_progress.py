import re
from datetime import timedelta
from html.parser import HTMLParser

import nh3
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.roles import CanWrite, can_write, is_report_reader, record_activity
from reporting.months import request_month
from reporting.services import Conflict, lock_state

from .images import image_file_response, validated_image_upload
from .models import WorkProgress, WorkProgressImage


IMAGE_ROOT = "/api/operations/regional_handovers/work-progress/images/"
IMAGE_PATH = re.compile(rf"{IMAGE_ROOT}([1-9]\d{{0,18}})/")


def filter_attribute(tag, attribute, value):
    if tag == "p" and attribute == "data-size":
        return value if value in {"small", "normal", "large"} else None
    if tag == "img":
        if attribute == "src":
            return value if IMAGE_PATH.fullmatch(value) else None
        return value[:255]
    if tag == "table" and attribute == "style":
        dimensions = re.fullmatch(r"width:\s*([0-9]{1,3})%;\s*height:\s*([0-9]{1,4})px;?", value)
        if dimensions:
            width, height = map(int, dimensions.groups())
            if 20 <= width <= 100 and 40 <= height <= 1200:
                return f"width: {width}%; height: {height}px"
    if tag in {"td", "th"} and attribute in {"colspan", "rowspan"}:
        return value if re.fullmatch(r"[1-9][0-9]?", value) else None
    return None


class ContentInspector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.maximum = 0
        self.images = set()
        self.invalid_image = False

    def handle_starttag(self, tag, attrs):
        if tag == "ul":
            self.depth += 1
            self.maximum = max(self.maximum, self.depth)
        if tag == "img":
            match = IMAGE_PATH.fullmatch(dict(attrs).get("src", ""))
            if match:
                self.images.add(int(match.group(1)))
            else:
                self.invalid_image = True

    def handle_endtag(self, tag):
        if tag == "ul":
            self.depth -= 1


class WorkProgressInput(serializers.Serializer):
    content_html = serializers.CharField(allow_blank=True, max_length=100_000)
    version = serializers.IntegerField(min_value=0)

    def validate_content_html(self, value):
        cleaned = nh3.clean(
            value,
            tags={"p", "br", "strong", "em", "ul", "li", "table", "thead", "tbody", "tr", "th", "td", "img"},
            attributes={
                "p": {"data-size"}, "table": {"style"}, "img": {"src", "alt"},
                "th": {"colspan", "rowspan"}, "td": {"colspan", "rowspan"},
            },
            attribute_filter=filter_attribute,
            url_schemes=set(),
        )
        content = ContentInspector()
        content.feed(cleaned)
        if content.maximum > 2:
            raise serializers.ValidationError("목록은 최대 2단계까지 들여쓸 수 있습니다.")
        if content.invalid_image:
            raise serializers.ValidationError("파일로 올린 사진만 본문에 넣을 수 있습니다.")
        if len(content.images) > 10:
            raise serializers.ValidationError("사진은 최대 10장까지 넣을 수 있습니다.")
        self.image_ids = content.images
        return cleaned


def progress_data(row):
    return {
        "content_html": row.content_html if row else "",
        "version": row.version if row else 0,
    }


def image_access(user):
    return Q(document__isnull=False) | Q(uploader=user, document__isnull=True)


@method_decorator(csrf_protect, name="dispatch")
class WorkProgressView(APIView):
    permission_classes = [CanWrite]

    def get(self, request):
        if is_report_reader(request.user):
            raise PermissionDenied()
        row = WorkProgress.objects.filter(period_month=request_month(request)).first()
        return Response({**progress_data(row), "can_edit": can_write(request.user)})

    @transaction.atomic
    def put(self, request):
        month = request_month(request)
        serializer = WorkProgressInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        lock_state()
        row = WorkProgress.objects.filter(period_month=month).first()
        before = progress_data(row)
        data = serializer.validated_data
        if data["version"] != before["version"]:
            raise Conflict("다른 사용자가 먼저 저장했습니다. 최신 내용을 확인한 뒤 다시 편집하세요.")

        images = WorkProgressImage.objects.filter(
            image_access(request.user), pk__in=serializer.image_ids, period_month=month,
        )
        if images.count() != len(serializer.image_ids):
            raise ValidationError({"content_html": ["이 문서에 첨부할 수 없는 사진이 포함되어 있습니다."]})

        action = "update" if row else "create"
        if row is None:
            row = WorkProgress(period_month=month)
        row.content_html = data["content_html"]
        row.version += 1
        row.save()
        images.filter(document__isnull=True).update(document=row)
        row.images.exclude(pk__in=serializer.image_ids).delete()

        after = progress_data(row)
        record_activity(request, action, f"{month:%Y-%m} 주요 업무 추진 현황 저장", "work_progress", row.pk, before=before, after=after)
        return Response({**after, "can_edit": True})


class WorkProgressReportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        row = WorkProgress.objects.filter(period_month=request_month(request)).first()
        return Response({"content_html": row.content_html if row else ""})


@method_decorator(csrf_protect, name="dispatch")
class WorkProgressImageUploadView(APIView):
    permission_classes = [CanWrite]
    parser_classes = [MultiPartParser]

    @transaction.atomic
    def post(self, request):
        month = request_month(request)
        upload = validated_image_upload(request.FILES.get("file"))
        lock_state()
        WorkProgressImage.objects.filter(
            uploader=request.user, document__isnull=True, created_at__lt=timezone.now() - timedelta(days=1),
        ).delete()
        image = WorkProgressImage.objects.create(
            period_month=month, uploader=request.user, file=upload, original_name=upload.name[:255],
        )
        return Response({"id": image.pk, "url": f"{IMAGE_ROOT}{image.pk}/", "original_name": image.original_name}, status=status.HTTP_201_CREATED)


class WorkProgressImageServeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        image = get_object_or_404(WorkProgressImage.objects.filter(image_access(request.user)), pk=pk)
        response = image_file_response(image)
        response["Cache-Control"] = "private, no-cache"
        return response
