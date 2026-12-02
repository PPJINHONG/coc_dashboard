from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.roles import record_activity
from reporting.history import capture_history
from reporting.months import request_month
from reporting.permissions import OperationsAdministrator
from reporting.services import bump, check_revision, lock_state, record_log

from .models import WorkResult
from .serializers import WorkResultSerializer


def apply_result(request, month, category, country_code, values, deleting=False):
    rows = WorkResult.objects.filter(period_month=month, category=category, country_code=country_code)
    row = get_object_or_404(rows) if deleting else rows.first()
    before = dict(WorkResultSerializer(row).data) if row else {}
    capture_history(request, 'work_results')
    if deleting:
        pk = row.pk
        action, label = 'delete', '삭제'
        row.delete()
        after = {}
    else:
        if 'id' in values:
            raise ValidationError('행 번호는 지정할 수 없습니다.')
        values = {**values, 'category': category, 'country_code': country_code}
        serializer = WorkResultSerializer(row, data=values)
        serializer.is_valid(raise_exception=True)
        row = serializer.save(period_month=month)
        pk = row.pk
        action, label = ('update', '수정') if before else ('create', '등록')
        after = dict(serializer.data)
    summary = f'{month:%Y-%m} {country_code} {row.get_category_display()} {label}'
    record_log(request, 'work_results', action, summary, before=before, after=after, month=month)
    record_activity(request, action, summary, 'work_result', pk, before=before, after=after)


@method_decorator(csrf_protect, name='dispatch')
class WorkResultView(APIView):
    permission_classes = [OperationsAdministrator]

    def put(self, request, category, country_code):
        return self.change(request, category, country_code)

    def delete(self, request, category, country_code):
        return self.change(request, category, country_code, deleting=True)

    @transaction.atomic
    def change(self, request, category, country_code, deleting=False):
        month = request_month(request)
        state = lock_state()
        check_revision(state, request.data.get('revision'))
        apply_result(request, month, category, country_code, request.data, deleting)
        bump(state)
        return Response({'revision': state.revision})


@method_decorator(csrf_protect, name='dispatch')
class WorkResultBatchView(APIView):
    permission_classes = [OperationsAdministrator]

    @transaction.atomic
    def put(self, request):
        month = request_month(request)
        state = lock_state()
        check_revision(state, request.data.get('revision'))
        changes = request.data.get('changes')
        if not isinstance(changes, list) or not 1 <= len(changes) <= 9:
            raise ValidationError('변경할 행을 확인하세요.')
        seen = set()
        for values in changes:
            if not isinstance(values, dict):
                raise ValidationError('변경할 행을 확인하세요.')
            category, region = values.get('category'), values.get('country_code')
            if not isinstance(category, str) or not isinstance(region, str) or (category, region) in seen:
                raise ValidationError('처리 구분과 리전을 확인하세요.')
            seen.add((category, region))
            apply_result(request, month, category, region, values, deleting=values.get('delete') is True)
        bump(state)
        return Response({'revision': state.revision})
