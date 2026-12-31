from rest_framework import serializers

from core.regional_time import REGION_ZONES, regional_instant
from core.roles import is_admin
from features.regional_handovers.models import RegionalHandover
from features.regional_requests.models import RegionalRequest
from reporting.serializers import month_field

from .models import NOTICE_COUNTRIES, RegionalNotice


class InlineImageSerializer(serializers.Serializer):
    offset = serializers.IntegerField(min_value=0)
    id = serializers.CharField(required=False, max_length=32)


class RegionalNoticeSerializer(serializers.ModelSerializer):
    month = month_field()
    inline_images = InlineImageSerializer(many=True, required=False, write_only=True, max_length=10)
    related_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), required=False, max_length=50)

    related_request_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), required=False, max_length=50)
    related_incident_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), required=False, max_length=50)

    def validate_related_request_ids(self, ids):
        if RegionalRequest.objects.filter(pk__in=ids).count() != len(ids):
            raise serializers.ValidationError("연결할 요청 작업을 확인하세요.")
        return ids

    def validate_related_incident_ids(self, ids):
        if RegionalHandover.objects.filter(category="issue", pk__in=ids).count() != len(ids):
            raise serializers.ValidationError("연결할 장애 현황을 확인하세요.")
        return ids

    def validate_related_ids(self, ids):
        if self.instance and self.instance.pk in ids:
            raise serializers.ValidationError("현재 공지는 연결할 수 없습니다.")
        if RegionalNotice.objects.filter(pk__in=ids).count() != len(ids):
            raise serializers.ValidationError("연결할 공지를 확인하세요.")
        return ids

    def validate_related_url(self, url):
        if url and not url.lower().startswith(("https://", "http://")):
            raise serializers.ValidationError("HTTP 또는 HTTPS 주소를 입력하세요.")
        return url

    created_at = serializers.DateTimeField(read_only=True, allow_null=True)
    region_name = serializers.CharField(read_only=True)
    country_code = serializers.ChoiceField(choices=NOTICE_COUNTRIES, required=False)
    scheduled_local = serializers.CharField(write_only=True, required=False)
    scheduled_end_local = serializers.CharField(write_only=True, required=False)
    can_edit = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = RegionalNotice
        fields = [
            "id", "month", "region", "region_name", "country_code", "scheduled_at", "scheduled_local",
            "scheduled_end_at", "scheduled_end_local",
            "attachments", "inline_images", "related_ids", "related_request_ids", "related_incident_ids", "related_url",
            "title", "content", "category", "author", "can_edit", "can_delete", "created_at", "updated_at",
        ]
        read_only_fields = ["attachments", "id", "month", "region_name", "author", "can_edit", "can_delete", "updated_at"]
        extra_kwargs = {
            "region": {"allow_null": False},
            "scheduled_at": {"required": False},
            "title": {"allow_blank": False},
            "content": {"allow_blank": True, "trim_whitespace": False},
            "category": {"allow_blank": False},
        }

    def get_can_edit(self, obj):
        request = self.context.get("request")
        return bool(request and is_admin(request.user))

    def get_can_delete(self, obj):
        request = self.context.get("request")
        return bool(request and obj.can_delete(request.user))

    def validate(self, data):
        for field in ("title", "category"):
            value = data.get(field)
            if isinstance(value, str):
                data[field] = value.strip()
        region = data.get("region")
        country = data.get("country_code")
        if region:
            if region.country_code not in REGION_ZONES or (country and country != region.country_code):
                raise serializers.ValidationError({"region": "선택한 권역과 리전을 확인하세요."})
            country = region.country_code
            data["country_code"] = None
        elif country:
            if self.instance and self.instance.region_id and country == self.instance.country:
                data["country_code"] = None
            else:
                data["region"] = None
        elif self.instance:
            country = self.instance.country
        else:
            raise serializers.ValidationError({"country_code": "권역을 선택하세요."})

        time_region = "KR" if country == "COMMON" else country
        for local_field, instant_field in (
            ("scheduled_local", "scheduled_at"),
            ("scheduled_end_local", "scheduled_end_at"),
        ):
            local = data.pop(local_field, None)
            if local is None:
                continue
            if instant_field in data:
                raise serializers.ValidationError({local_field: "일정은 하나의 형식으로 입력하세요."})
            data[instant_field] = regional_instant(local, time_region, local_field, getattr(self.instance, instant_field, None))

        start = data.get("scheduled_at", getattr(self.instance, "scheduled_at", None))
        end = data.get("scheduled_end_at", getattr(self.instance, "scheduled_end_at", None))
        if start is None:
            raise serializers.ValidationError({"scheduled_local": "작업 시작 일시를 입력하세요."})
        if end is not None and end < start:
            raise serializers.ValidationError({"scheduled_end_local": "작업 종료 일시는 시작 일시보다 빠를 수 없습니다."})
        return data

    def to_representation(self, instance):
        values = super().to_representation(instance)
        values["country_code"] = instance.country
        return values
