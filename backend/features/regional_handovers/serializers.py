import re
from html.parser import HTMLParser

import nh3
from django.utils import timezone
from rest_framework import serializers

from core.roles import can_modify_owned_record

from .models import RegionalHandover, RegionalHandoverImage


IMAGE_PATH = re.compile(r"^/api/operations/regional_handovers/images/(\d+)/$")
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

    def inspect_image(self, attrs):
        src = dict(attrs).get("src", "")
        match = IMAGE_PATH.fullmatch(src)
        if match:
            self.image_ids.append(int(match.group(1)))
        else:
            self.invalid_image = True

    def handle_starttag(self, tag, attrs):
        if tag == "img":
            self.inspect_image(attrs)

    def handle_startendtag(self, tag, attrs):
        if tag == "img":
            self.inspect_image(attrs)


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
        raise serializers.ValidationError("이 핸드오버에 업로드한 이미지만 본문에 넣을 수 있습니다.")
    if not "".join(inspector.text).strip() and not inspector.image_ids:
        raise serializers.ValidationError("내용을 입력하세요.")
    if len(cleaned) > 100_000:
        raise serializers.ValidationError("내용은 100,000자를 넘을 수 없습니다.")
    return cleaned, list(dict.fromkeys(inspector.image_ids))


def referenced_image_ids(handover):
    inspector = _ContentInspector()
    inspector.feed(handover.content_html)
    return set(inspector.image_ids)


def referenced_images(handover):
    image_ids = referenced_image_ids(handover)
    return [image for image in handover.images.all() if image.pk in image_ids]


class RegionalHandoverImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = RegionalHandoverImage
        fields = ["id", "url", "original_name"]

    def get_url(self, obj):
        return f"/api/operations/regional_handovers/images/{obj.pk}/"


class HandoverMonthField(serializers.DateField):
    def get_attribute(self, instance):
        return instance.effective_month


class HandoverDateField(serializers.DateField):
    def get_attribute(self, instance):
        return instance.effective_date


class RegionalHandoverSerializer(serializers.ModelSerializer):
    month = HandoverMonthField(source="period_month", format="%Y-%m", input_formats=["%Y-%m"], required=False)
    handover_date = HandoverDateField(required=False, input_formats=["%Y-%m-%d"])
    region_label = serializers.CharField(source="get_region_display", read_only=True)
    priority_label = serializers.CharField(source="get_priority_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    images = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = RegionalHandover
        fields = [
            "id", "region", "region_label", "priority", "priority_label", "status", "status_label",
            "category", "category_label", "month", "handover_date", "title", "report_headline", "content_html", "author_name", "images",
            "can_edit", "can_delete", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "region_label", "priority_label", "status_label", "category_label", "author_name",
            "images", "can_edit", "can_delete", "created_at", "updated_at",
        ]
        extra_kwargs = {"title": {"allow_blank": False}, "content_html": {"allow_blank": False}}

    def get_can_edit(self, obj):
        request = self.context.get("request")
        return bool(request and can_modify_owned_record(request.user, obj.author_id))

    def get_can_delete(self, obj):
        return self.get_can_edit(obj)

    def get_images(self, obj):
        return RegionalHandoverImageSerializer(referenced_images(obj), many=True).data

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("제목을 입력하세요.")
        return value

    def validate_content_html(self, value):
        cleaned, image_ids = sanitize_content(value)
        self.context["content_image_ids"] = image_ids
        return cleaned

    def validate(self, attrs):
        date = attrs.get("handover_date")
        month = attrs.get("period_month")
        if date:
            if month and date.replace(day=1) != month:
                raise serializers.ValidationError({"handover_date": ["생성일과 기준 월을 같은 달로 입력하세요."]})
            attrs["period_month"] = None
        elif month and self.instance and month != self.instance.effective_month:
            attrs["handover_date"] = None
        elif self.instance is None and not month:
            attrs["handover_date"] = timezone.localdate()

        existing_priority = self.instance.priority if self.instance else RegionalHandover.PRIORITY_NORMAL
        existing_headline = self.instance.report_headline if self.instance else ""
        priority = attrs.get("priority", existing_priority)
        headline = attrs.get("report_headline", existing_headline)
        if priority == RegionalHandover.PRIORITY_HIGH and not headline:
            if existing_priority != RegionalHandover.PRIORITY_HIGH or existing_headline:
                raise serializers.ValidationError({"report_headline": ["리포트에 표시할 하이라이트를 입력하세요."]})
        return attrs
