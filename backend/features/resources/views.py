from datetime import date

from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.roles import record_activity
from reporting.history import capture_history
from reporting.models import REGION_CODES
from reporting.months import month_label, request_month
from reporting.permissions import OperationsAdministrator, ReportingPermission
from reporting.services import bump, check_revision, lock_state, record_conflict_message, record_log, record_version_changed

from .models import DEFAULT_RESOURCE_SERVICES, InfrastructureResource, ResourceOption
from .serializers import ResourceOptionSerializer, ResourceSerializer


def service_options():
    values = list(ResourceOption.objects.filter(kind=ResourceOption.Kind.SERVICE).values_list("value", flat=True))
    return list(dict.fromkeys([value for value in DEFAULT_RESOURCE_SERVICES if value in values] + values))


@method_decorator(csrf_protect, name="dispatch")
class ResourceOptionsView(APIView):
    permission_classes = [OperationsAdministrator]

    def get(self, request):
        return Response({"service": service_options(), "region_code": list(REGION_CODES)})

    @transaction.atomic
    def post(self, request):
        return self.save_option(request)

    @transaction.atomic
    def patch(self, request):
        return self.save_option(request, editing=True)

    def save_option(self, request, *, editing=False):
        state = lock_state()
        serializer = ResourceOptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        kind, value = serializer.validated_data["kind"], serializer.validated_data["value"]
        previous = request.data.get("previous") if editing else None
        options = service_options()
        if editing:
            self.check_option(previous, options)
        if any(option != previous and option.casefold() == value.casefold() for option in options):
            raise ValidationError({"value": "이미 등록된 값입니다."})
        try:
            with transaction.atomic():
                option = ResourceOption.objects.filter(kind=kind, value=previous).first() if editing else None
                if option is not None:
                    option.value = value
                    option.save(update_fields=["value"])
                else:
                    option = serializer.save()
                if editing and previous != value:
                    InfrastructureResource.objects.filter(service=previous).update(
                        service=value, updated_at=timezone.now(),
                    )
        except IntegrityError as exc:
            raise ValidationError({"value": "이미 등록된 값입니다."}) from exc
        bump(state)
        action, label = ("update", "수정") if editing else ("create", "등록")
        after = {"kind": kind, "value": value}
        before = {"kind": kind, "value": previous} if editing else None
        record_activity(request, action, f"인프라 자원 {option.get_kind_display()} {label}",
                        "resource_option", option.pk, before=before, after=after)
        return Response(after, status=status.HTTP_200_OK if editing else status.HTTP_201_CREATED)

    @staticmethod
    def check_option(value, options):
        if not isinstance(value, str) or value not in options:
            raise ValidationError({"value": "등록된 항목을 선택하세요."})

    @transaction.atomic
    def delete(self, request):
        state = lock_state()
        serializer = ResourceOptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        kind, value = serializer.validated_data["kind"], serializer.validated_data["value"]
        self.check_option(value, service_options())
        if InfrastructureResource.objects.filter(service=value).exists():
            raise ValidationError({"value": "사용 중인 항목은 삭제할 수 없습니다. 연결된 항목에서 다른 값을 선택하세요."})
        option = get_object_or_404(ResourceOption, kind=kind, value=value)
        option_id = option.pk
        label = option.get_kind_display()
        option.delete()
        bump(state)
        record_activity(request, "delete", f"인프라 자원 {label} 삭제", "resource_option", option_id,
                        before={"kind": kind, "value": value})
        return Response(status=status.HTTP_204_NO_CONTENT)


def resource_input(request, *, creating=False):
    values = request.data.copy()
    values.pop("revision", None)
    values.pop("month", None)
    values.pop("original", None)
    values.pop("expected_updated_at", None)
    supplied_id = values.pop("id", None)
    if supplied_id is not None:
        message = "새 자원에는 번호를 지정할 수 없습니다." if creating else "자원 번호는 변경할 수 없습니다."
        raise ValidationError({"id": message})
    return values


def resource_snapshot(resource):
    return dict(ResourceSerializer(resource).data)


@method_decorator(csrf_protect, name="dispatch")
class ResourceListCreateView(APIView):
    permission_classes = [ReportingPermission]

    @transaction.atomic
    def post(self, request):
        month = request_month(request)
        state = lock_state()
        serializer = ResourceSerializer(data=resource_input(request, creating=True))
        serializer.is_valid(raise_exception=True)
        existing = InfrastructureResource.objects.filter(
            period_month=month,
            region=serializer.validated_data["region"],
            service=serializer.validated_data["service"],
        ).first()
        if existing:
            return Response({
                "non_field_errors": ["같은 기준 월의 리전·서비스 자원이 이미 있습니다."],
                "row": resource_snapshot(existing),
            }, status=status.HTTP_400_BAD_REQUEST)
        capture_history(request, "resources")
        try:
            with transaction.atomic():
                resource = serializer.save(period_month=month)
        except IntegrityError as exc:
            raise ValidationError({"non_field_errors": ["같은 기준 월의 리전·서비스 자원이 이미 있습니다."]}) from exc
        after = resource_snapshot(resource)
        bump(state)
        summary = f"{month_label(month)} 인프라 자원 #{resource.pk} 등록"
        record_log(request, "resources", "create", summary, after=after, month=month)
        record_activity(request, "create", summary, "infrastructure_resource", resource.pk, after=after)
        return Response({"revision": state.revision, "row": after}, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class ResourceDetailView(APIView):
    permission_classes = [ReportingPermission]

    @transaction.atomic
    def patch(self, request, pk):
        month = request_month(request)
        state = lock_state()
        if "original" not in request.data and "expected_updated_at" not in request.data:
            check_revision(state, request.data.get("revision"))
        resource = get_object_or_404(
            InfrastructureResource.objects.select_for_update(),
            pk=pk,
            period_month=month,
        )
        before = resource_snapshot(resource)
        serializer = ResourceSerializer(
            resource,
            data=resource_input(request),
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        changes = {
            key: value.pk if key == "region" else value
            for key, value in serializer.validated_data.items()
        }
        conflicts = []
        if "original" in request.data:
            original = request.data["original"]
            if not isinstance(original, dict) or original.keys() != changes.keys():
                raise ValidationError({"original": "수정할 항목의 원래 값을 함께 보내세요."})
            conflicts = [
                key for key, value in changes.items()
                if before[key] != original[key] and before[key] != value
            ]
        changed_since_open = "expected_updated_at" in request.data and record_version_changed(resource, request.data["expected_updated_at"])
        if conflicts or changed_since_open:
            return Response({
                "detail": record_conflict_message("resources", resource),
                "fields": conflicts,
                "row": before,
            }, status=status.HTTP_409_CONFLICT)
        if all(before[key] == value for key, value in changes.items()):
            return Response({"revision": state.revision, "row": before})
        capture_history(request, "resources")
        try:
            with transaction.atomic():
                resource = serializer.save()
        except IntegrityError as exc:
            raise ValidationError({"non_field_errors": ["같은 기준 월의 리전·서비스 자원이 이미 있습니다."]}) from exc
        after = resource_snapshot(resource)
        bump(state)
        summary = f"{month_label(month)} 인프라 자원 #{resource.pk} 수정"
        record_log(request, "resources", "update", summary, before=before, after=after, month=month)
        record_activity(request, "update", summary, "infrastructure_resource", resource.pk, before=before, after=after)
        return Response({"revision": state.revision, "row": after})

    @transaction.atomic
    def delete(self, request, pk):
        month = request_month(request)
        state = lock_state()
        if "updated_at" not in request.data:
            check_revision(state, request.data.get("revision"))
        resource = get_object_or_404(
            InfrastructureResource.objects.select_for_update(),
            pk=pk,
            period_month=month,
        )
        before = resource_snapshot(resource)
        if "updated_at" in request.data and request.data["updated_at"] != before["updated_at"]:
            return Response({
                "detail": record_conflict_message("resources", resource),
            }, status=status.HTTP_409_CONFLICT)
        capture_history(request, "resources")
        resource.delete()
        bump(state)
        summary = f"{month_label(month)} 인프라 자원 #{pk} 삭제"
        record_log(request, "resources", "delete", summary, before=before, month=month)
        record_activity(request, "delete", summary, "infrastructure_resource", pk, before=before)
        return Response({"revision": state.revision})


class ResourceTrendView(APIView):
    permission_classes = [ReportingPermission]

    def get(self, request):
        end = request_month(request)
        length = request.query_params.get("months", "3")
        if length not in {"1", "2", "3", "6", "12"}:
            raise ValidationError({"months": "지원하지 않는 조회 기간입니다."})
        first = end.year * 12 + end.month - int(length)
        if first < 12:
            raise ValidationError({"month": "조회 가능한 기준 월을 선택하세요."})
        start = date(first // 12, first % 12 + 1, 1)
        rows = InfrastructureResource.objects.filter(period_month__range=(start, end)).values(
            "period_month", "region", "host_count", "vm_count", "compute_rack_count", "storage_count",
        )
        months = {}
        for row in rows:
            month = row.pop("period_month").strftime("%Y-%m")
            months.setdefault(month, []).append(row)
        return Response(months)
