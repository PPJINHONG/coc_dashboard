import re
from datetime import timedelta, timezone as datetime_timezone
from zoneinfo import ZoneInfo
from html.parser import HTMLParser

import nh3
from django.utils import timezone
from rest_framework import serializers

from core.regional_time import REGION_ZONES, regional_instant
from core.roles import can_modify_owned_record, can_write
from features.staff.models import StaffAssignment

from .models import RegionalRequest, RegionalRequestComment, RegionalRequestImage


TIMEZONES = {
    **{zone: ZoneInfo(zone) for zone in REGION_ZONES.values()},
    "UTC": datetime_timezone.utc,
    "KST": datetime_timezone(timedelta(hours=9), "KST"),
    "CET": datetime_timezone(timedelta(hours=1), "CET"),
}
IMAGE_PATH = re.compile(r"^/api/operations/regional_requests/images/(\d+)/$")
ALLOWED_TAGS = {
    "p", "br", "strong", "em", "s", "code", "pre", "blockquote",
    "h2", "h3", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "img",
}
ALLOWED_ATTRIBUTES = {
    "img": {"src", "alt", "title"},
    "th": {"colspan", "rowspan"},
    "td": {"colspan", "rowspan"},
}


class _ContentInspector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []
        self.image_ids = []
        self.invalid_image = False

    def handle_data(self, data):
        self.text.append(data)

    def handle_starttag(self, tag, attrs):
        if tag != "img":
            return
        src = dict(attrs).get("src", "")
        match = IMAGE_PATH.fullmatch(src)
        if match:
            self.image_ids.append(int(match.group(1)))
        else:
            self.invalid_image = True


def sanitize_content(value):
    cleaned = nh3.clean(
        value or "",
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        url_schemes=set(),
        strip_comments=True,
    ).strip()
    inspector = _ContentInspector()
    inspector.feed(cleaned)
    if inspector.invalid_image:
        raise serializers.ValidationError("업로드한 요청 작업 이미지만 본문에 넣을 수 있습니다.")
    if not "".join(inspector.text).strip() and not inspector.image_ids:
        raise serializers.ValidationError("내용을 입력하세요.")
    if len(cleaned) > 100_000:
        raise serializers.ValidationError("내용은 100,000자를 넘을 수 없습니다.")
    return cleaned, list(dict.fromkeys(inspector.image_ids))


def local_value(value, timezone_code):
    if value is None:
        return None
    return timezone.localtime(value, TIMEZONES[timezone_code]).strftime("%Y-%m-%dT%H:%M")


class RegionalRequestImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = RegionalRequestImage
        fields = ["id", "url", "original_name"]

    def get_url(self, obj):
        return f"/api/operations/regional_requests/images/{obj.pk}/"


class RegionalRequestCommentSerializer(serializers.ModelSerializer):
    class Meta:
        model = RegionalRequestComment
        fields = ["id", "author_name", "content", "created_at"]
        read_only_fields = ["id", "author_name", "created_at"]
        extra_kwargs = {
            "content": {"error_messages": {"blank": "코멘트를 입력하세요.", "max_length": "코멘트는 2,000자까지 입력할 수 있습니다."}},
        }


def registered_staff_name(value):
    if not StaffAssignment.objects.filter(staff__staff_name=value).exists():
        raise serializers.ValidationError("인력 현황에 등록된 인원을 선택하세요.")
    return value


class RegionalRequestSerializer(serializers.ModelSerializer):
    month = serializers.SerializerMethodField()
    region_name = serializers.CharField(source="get_region_display", read_only=True)
    requested_date = serializers.DateField(write_only=True, required=False, input_formats=["%Y-%m-%d"])
    assignee_schedules = serializers.SerializerMethodField()
    schedule_start_local = serializers.CharField(write_only=True, required=False)
    schedule_end_local = serializers.CharField(write_only=True, required=False)
    schedule_start_display = serializers.SerializerMethodField()
    schedule_end_display = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    timezone_label = serializers.CharField(source="get_schedule_timezone_display", read_only=True)
    images = RegionalRequestImageSerializer(many=True, read_only=True)
    comment_count = serializers.IntegerField(read_only=True)
    ticket_number = serializers.SerializerMethodField()
    can_edit_content = serializers.SerializerMethodField()
    can_update_assignment = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = RegionalRequest
        fields = [
            "id", "ticket_number", "month", "region", "region_name", "title", "content_html", "requester",
            "requested_at", "requested_date", "schedule_timezone", "timezone_label", "schedule_start", "schedule_end",
            "schedule_start_local", "schedule_end_local", "schedule_start_display", "schedule_end_display",
            "status", "status_label", "assignee_schedules", "assignee_regions", "assignee_name", "author_name",
            "images", "comment_count", "can_edit_content", "can_update_assignment", "can_delete", "updated_at",
        ]
        read_only_fields = [
            "id", "requested_at", "schedule_start", "schedule_end", "schedule_timezone", "author_name", "updated_at",
        ]
        extra_kwargs = {
            "title": {"allow_blank": False},
            "requester": {"allow_blank": False},
        }

    def get_month(self, obj):
        return obj.period_month.strftime("%Y-%m")

    def get_ticket_number(self, obj) -> str | None:
        numbering = getattr(obj, "numbering", None)
        return str(numbering) if numbering else None

    def get_schedule_start_display(self, obj):
        return local_value(obj.schedule_start, obj.schedule_timezone)

    def get_schedule_end_display(self, obj):
        return local_value(obj.schedule_end, obj.schedule_timezone)

    def get_assignee_schedules(self, obj):
        schedules = []
        for country in obj.assignee_regions or [obj.region]:
            zone = ZoneInfo(REGION_ZONES[country])
            start = obj.schedule_start.astimezone(zone)
            end = obj.schedule_end.astimezone(zone)
            schedules.append({
                "region": country, "start": start.isoformat(timespec="minutes"), "end": end.isoformat(timespec="minutes"),
                "start_zone": start.tzname(), "end_zone": end.tzname(),
            })
        return schedules

    def get_can_edit_content(self, obj):
        request = self.context.get("request")
        return bool(request and can_modify_owned_record(request.user, obj.author_id))

    def get_can_update_assignment(self, obj):
        request = self.context.get("request")
        return bool(request and can_write(request.user))

    def get_can_delete(self, obj):
        return self.get_can_edit_content(obj)

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("제목을 입력하세요.")
        return value

    def validate_requester(self, value):
        return registered_staff_name(value)

    def validate_content_html(self, value):
        cleaned, image_ids = sanitize_content(value)
        self.context["content_image_ids"] = image_ids
        return cleaned

    def validate_assignee_regions(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("담당 권역은 목록으로 입력하세요.")
        unique = list(dict.fromkeys(value))
        invalid = [item for item in unique if item not in RegionalRequest.ASSIGNEE_REGION_CHOICES]
        if invalid:
            raise serializers.ValidationError("담당 권역은 KR, NA, EU 중에서 선택하세요.")
        return unique

    def validate_assignee_name(self, value):
        return registered_staff_name(value) if value else ""

    def validate(self, attrs):
        start_local = attrs.pop("schedule_start_local", None)
        end_local = attrs.pop("schedule_end_local", None)
        if self.instance is None and (start_local is None or end_local is None):
            raise serializers.ValidationError({"schedule_start_local": "작업 시작과 종료 시간을 입력하세요."})
        if (start_local is None) != (end_local is None):
            raise serializers.ValidationError({"schedule_start_local": "작업 시작과 종료 시간을 함께 입력하세요."})
        country = attrs.get("region") or getattr(self.instance, "region", None)
        if start_local is not None or "region" in attrs:
            attrs["schedule_timezone"] = "KST" if country == "KR" else REGION_ZONES[country]
        if start_local is not None:
            for field, value in (("schedule_start", start_local), ("schedule_end", end_local)):
                attrs[field] = regional_instant(value, country, f"{field}_local", getattr(self.instance, field, None))

        start = attrs.get("schedule_start") or getattr(self.instance, "schedule_start", None)
        end = attrs.get("schedule_end") or getattr(self.instance, "schedule_end", None)
        if start and end and end <= start:
            raise serializers.ValidationError({"schedule_end_local": "종료 시간은 시작 시간보다 늦어야 합니다."})

        requested_date = attrs.pop("requested_date", None)
        if requested_date is not None or self.instance is None:
            requested_at = timezone.localtime(self.instance.requested_at if self.instance else timezone.now())
            if requested_date is not None:
                requested_at += requested_date - requested_at.date()
            attrs["requested_at"] = requested_at
            attrs["period_month"] = requested_at.date().replace(day=1)
        return attrs
