from datetime import date

import pytest
from rest_framework.test import APIClient

from features.resources.models import InfrastructureResource as Resource, ResourceMonthStart
from features.resources.rollover import start_resource_month
from reporting.models import ChangeLog, DataState, Region


DEC = date(2026, 12, 1)
JAN = date(2027, 1, 1)


@pytest.fixture
def january(db, monkeypatch, settings):
    settings.DEVELOPMENT_AUTH_BYPASS = True
    monkeypatch.setattr('django.utils.timezone.localdate', lambda: JAN)
    region = Region.objects.create(id=101, region_name='서울')
    return Resource.objects.create(
        period_month=DEC, region=region, service='HCLOUD', host_count=12, vm_count=None,
        compute_rack_count=0, storage_count=3, remarks='이전 비고',
    )


def test_first_snapshot_and_worker_copy_only_once(january):
    Resource.objects.create(period_month=DEC, region=january.region, service='CCS', host_count=5)
    response = APIClient().get('/api/operations/current/')
    assert response.status_code == 200
    assert response.data['month'] == '2027-01'
    assert response.data['totals']['hosts'] == 17
    assert response.data['revision'] == 1
    assert [r['remarks'] for r in response.data['resources']] == ['전월 데이터입니다.'] * 2
    row = Resource.objects.get(period_month=JAN, service='HCLOUD')
    assert row.pk != january.pk
    assert (row.region_id, row.host_count, row.vm_count, row.compute_rack_count, row.storage_count) == (
        january.region_id, 12, None, 0, 3,
    )
    row.remarks = '사용자 변경'
    row.save()
    start_resource_month()
    row.refresh_from_db()
    assert row.remarks == '사용자 변경'
    Resource.objects.filter(period_month=JAN).delete()
    start_resource_month()
    assert not Resource.objects.filter(period_month=JAN).exists()
    assert DataState.objects.get().revision == 1
    assert ChangeLog.objects.filter(section='resources', period_month=JAN).count() == 1
    january.refresh_from_db()
    assert january.remarks == '이전 비고'


def test_worker_first_and_no_past_or_future_copy(january):
    for month in ['2026-11', '2027-02']:
        assert APIClient().get('/api/operations/current/', {'month': month}).data['resources'] == []
    assert not ResourceMonthStart.objects.exists()
    start_resource_month()
    assert Resource.objects.get(period_month=JAN).remarks == '전월 데이터입니다.'
    assert len(APIClient().get('/api/operations/current/').data['resources']) == 1


def test_existing_month_is_unchanged(january):
    original = Resource.objects.create(period_month=JAN, region=january.region, service='CCS', remarks='확정')
    start_resource_month()
    assert Resource.objects.get(period_month=JAN).pk == original.pk
    assert Resource.objects.get(pk=original.pk).remarks == '확정'
    assert DataState.objects.get().revision == 0


def test_no_fallback_to_older_month(january):
    Resource.objects.filter(pk=january.pk).update(period_month=date(2026, 11, 1))
    start_resource_month()
    assert not Resource.objects.filter(period_month=JAN).exists()
