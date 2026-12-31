from datetime import timedelta

from django.db import transaction

from reporting.models import ChangeLog
from reporting.months import current_month, month_label
from reporting.services import bump, lock_state

from .models import InfrastructureResource, ResourceMonthStart


@transaction.atomic
def start_resource_month():
    state = lock_state()
    month = current_month()
    initialize_resources(month, state)


def initialize_resources(month, state):
    """호출자가 운영 데이터 잠금을 보유한 상태에서 이번 달만 초기화합니다."""
    if month != current_month() or ResourceMonthStart.objects.filter(pk=month).exists():
        return
    ResourceMonthStart.objects.create(period_month=month)
    rows = InfrastructureResource.objects
    if rows.filter(period_month=month).exists():
        return
    # 자동화 도입 전 또는 월초에 직접 비운 목록도 보호합니다.
    if ChangeLog.objects.filter(section='resources', period_month=month).exists():
        return

    previous = (month - timedelta(days=1)).replace(day=1)
    source = rows.filter(period_month=previous).values(
        'region_id', 'service', 'host_count', 'vm_count', 'compute_rack_count', 'storage_count',
    )
    copies = [
        InfrastructureResource(**values, period_month=month, remarks='전월 데이터입니다.')
        for values in source
    ]
    if not copies:
        return
    rows.bulk_create(copies)
    bump(state)
    ChangeLog.objects.create(
        section='resources', period_month=month, action='create', actor_name='시스템',
        summary=f'{month_label(month)} 인프라 자원 {len(copies)}건 전월 데이터 자동 복사',
    )
