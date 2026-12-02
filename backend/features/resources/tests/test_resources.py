# 인프라 자원 현재값 저장 규칙: 수량 검사·원자적 저장·Rack 열·예전 열 거절·행 복사.
import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from rest_framework.test import APIClient

from features.resources.models import InfrastructureResource
from reporting.models import DataState, Region

ROOT = '/api/operations/'
ADMIN = '/api/db-admin/'


@pytest.fixture(autouse=True)
def development(settings):
    settings.DEVELOPMENT_AUTH_BYPASS = True


@pytest.fixture
def client(db):
    client = APIClient()
    client.force_login(get_user_model().objects.create_user(username='operator-admin@example.com', is_staff=True))
    return client


@pytest.fixture
def base(db):
    Region.objects.create(id=101, region_name='테스트 리전')


def resource(**values):
    return {'region': 101, 'service': 'HCLOUD', 'host_count': 12, 'vm_count': None, **values}


def save(client, rows, revision=0):
    return client.put(ADMIN + 'sections/resources/', {'revision': revision, 'rows': rows}, format='json')


@pytest.mark.django_db
@pytest.mark.parametrize('rows', [
    [resource(host_count=-1)],
    [resource(service='')],
    [resource(service='X' * 81)],
    [resource(), resource()],
    [resource(region='missing')],
])
def test_invalid_resource_edits_are_atomic(client, base, rows):
    assert save(client, rows).status_code == 400
    assert not InfrastructureResource.objects.exists()
    assert DataState.objects.count() == 0


@pytest.mark.django_db
def test_deleting_current_row_removes_it_from_database(client, base):
    assert save(client, [resource()]).status_code == 200
    assert save(client, [], 1).status_code == 200
    assert not InfrastructureResource.objects.exists()
    assert client.get(ROOT + 'current/').data['resources'] == []


@pytest.mark.django_db
def test_compute_and_storage_rack_fields(client, base):
    assert save(client, [resource(storage_count=7)]).status_code == 200
    snapshot = client.get(ROOT + 'current/').data
    assert snapshot['totals']['storage'] == 7
    assert snapshot['totals']['missing_storage_rows'] == 0
    assert snapshot['resources'][0]['compute_rack_count'] is None
    row = {key: value for key, value in snapshot['resources'][0].items() if key != 'updated_at'}
    assert save(client, [{**row, 'compute_rack_count': 4}], 1).status_code == 200
    assert client.get(ROOT + 'current/').data['resources'][0]['compute_rack_count'] == 4
    assert save(client, [{**row, 'compute_rack_count': -1}], 2).status_code == 400
    with connection.cursor() as cursor:
        columns = connection.introspection.get_table_description(cursor, 'infra_resources')
    assert {'compute_rack_count', 'storage_count'} <= {column.name for column in columns}


@pytest.mark.django_db
def test_current_resource_columns_and_unique_constraint(db):
    with connection.cursor() as cursor:
        infra_columns = {col.name for col in connection.introspection.get_table_description(cursor, 'infra_resources')}
        constraints = connection.introspection.get_constraints(cursor, 'infra_resources')
    assert {'service', 'storage_count'} <= infra_columns
    assert 'service_code' not in infra_columns
    assert not {'zone_name', 'storage_rack_count', 'environment_name'} & infra_columns
    assert constraints['unique_monthly_resource_service']['columns'] == ['period_month', 'region_id', 'service']
    assert 'resource_valid_service' not in constraints
    assert 'unique_current_resource_service' not in constraints
    assert 'unique_current_resource_environment' not in constraints


@pytest.mark.django_db
@pytest.mark.parametrize('retired', [{'zone_name': 'Old', 'storage_rack_count': 7}, {'environment_name': '운영'}])
def test_old_client_resource_columns_are_rejected_without_mutation(client, base, retired):
    response = save(client, [{'region': 101, 'service': 'HCLOUD', **retired}])
    assert response.status_code == 400
    assert not InfrastructureResource.objects.exists()


@pytest.mark.django_db
def test_copied_resource_can_save_as_new_service_and_duplicates_are_atomic(client, base):
    assert save(client, [resource(storage_count=3)]).status_code == 200
    original = client.get(ROOT + 'current/').data['resources'][0]
    assert 'environment_name' not in original
    copy = {key: value for key, value in original.items() if key not in ('id', 'updated_at')}
    assert save(client, [original, copy], 1).status_code == 400
    assert InfrastructureResource.objects.count() == 1
    copy['service'] = 'CCS'
    assert save(client, [original, copy], 1).status_code == 200
    assert InfrastructureResource.objects.count() == 2
    assert client.get(ROOT + 'current/').data['totals']['storage'] == 6


def test_resource_trend_limits_months_and_keeps_missing_values(client, base, settings):
    from datetime import date

    for month in [date(2025, 12, 1), date(2026, 1, 1), date(2026, 3, 1)]:
        InfrastructureResource.objects.create(period_month=month, region_id=101, service='HCLOUD', host_count=0)
    url = ROOT + 'resources/trend/'
    response = client.get(url, {'month': '2026-03', 'months': 3})
    assert response.status_code == 200
    assert set(response.data) == {'2026-01', '2026-03'}
    assert response.data['2026-03'][0]['host_count'] == 0
    assert response.data['2026-03'][0]['vm_count'] is None
    assert set(client.get(url, {'month': '2026-03', 'months': 6}).data) == {'2025-12', '2026-01', '2026-03'}
    assert client.get(url, {'months': 13}).status_code == 400
    settings.DEVELOPMENT_AUTH_BYPASS = False
    assert APIClient().get(url).status_code == 403


@pytest.mark.django_db
def test_resource_tab_create_update_and_delete_record_history(client, base):
    from core.models import UserActivity
    from reporting.models import ChangeLog

    payload = {
        'revision': 0,
        'month': '2026-11',
        'region': 101,
        'service': 'HCLOUD',
        'host_count': 12,
        'vm_count': None,
        'compute_rack_count': 3,
        'storage_count': 4,
        'remarks': '최초 등록',
    }
    created = client.post(ROOT + 'resources/', payload, format='json')
    assert created.status_code == 201, created.data
    resource_id = created.data['row']['id']
    resource_row = InfrastructureResource.objects.get(pk=resource_id)
    assert resource_row.period_month.isoformat() == '2026-11-01'
    assert created.data['revision'] == 1

    updated = client.patch(
        ROOT + f'resources/{resource_id}/',
        {**payload, 'revision': 1, 'host_count': 21, 'remarks': '수정 완료'},
        format='json',
    )
    assert updated.status_code == 200, updated.data
    assert updated.data['revision'] == 2
    resource_row.refresh_from_db()
    assert resource_row.host_count == 21
    assert resource_row.remarks == '수정 완료'

    deleted = client.delete(
        ROOT + f'resources/{resource_id}/',
        {'revision': 2, 'month': '2026-11'},
        format='json',
    )
    assert deleted.status_code == 200, deleted.data
    assert deleted.data['revision'] == 3
    assert not InfrastructureResource.objects.exists()
    assert list(ChangeLog.objects.values_list('action', flat=True)) == ['delete', 'update', 'create']
    assert list(
        UserActivity.objects.filter(target_type='infrastructure_resource').values_list('action', flat=True)
    ) == ['delete', 'update', 'create']
    assert ChangeLog.objects.first().before_data['id'] == resource_id


@pytest.mark.django_db
def test_resource_tab_writes_are_admin_only(base, settings):
    settings.DEVELOPMENT_AUTH_BYPASS = False
    payload = {
        'revision': 0,
        'month': '2026-11',
        'region': 101,
        'service': 'HCLOUD',
        'host_count': 1,
    }
    anonymous = APIClient()
    assert anonymous.post(ROOT + 'resources/', payload, format='json').status_code == 403
    assert anonymous.patch(ROOT + 'resources/1/', payload, format='json').status_code == 403
    assert anonymous.delete(ROOT + 'resources/1/', payload, format='json').status_code == 403

    user = get_user_model().objects.create_user(username='resource-user@example.com')
    member = APIClient()
    member.force_login(user)
    assert member.post(ROOT + 'resources/', payload, format='json').status_code == 403
    assert member.patch(ROOT + 'resources/1/', payload, format='json').status_code == 403
    assert member.delete(ROOT + 'resources/1/', payload, format='json').status_code == 403
    assert not InfrastructureResource.objects.exists()


@pytest.mark.django_db
def test_resource_tab_rejects_duplicate_and_wrong_month(client, base):
    payload = {
        'revision': 0,
        'month': '2026-11',
        'region': 101,
        'service': 'HCLOUD',
        'host_count': 1,
    }
    created = client.post(ROOT + 'resources/', payload, format='json')
    assert created.status_code == 201
    resource_id = created.data['row']['id']
    duplicate = client.post(ROOT + 'resources/', {**payload, 'revision': 1}, format='json')
    assert duplicate.status_code == 400
    assert duplicate.data['row'] == created.data['row']
    assert InfrastructureResource.objects.count() == 1
    assert DataState.objects.get(pk=1).revision == 1
    wrong_month = client.patch(
        ROOT + f'resources/{resource_id}/',
        {**payload, 'revision': 1, 'month': '2026-12', 'host_count': 2},
        format='json',
    )
    assert wrong_month.status_code == 404
    assert InfrastructureResource.objects.get(pk=resource_id).host_count == 1


def test_resource_creation_from_empty_month_survives_unrelated_writes(client, base):
    month = '2026-11'
    snapshot = client.get(ROOT + 'current/', {'month': month}).data
    assert snapshot['resources'] == []
    assert client.post(ADMIN + 'common/regions/', {'region_name': '별도 리전'}, format='json').status_code == 201

    for service in ('HCLOUD', 'CCS'):
        response = client.post(ROOT + 'resources/', {
            **resource(service=service), 'month': month, 'revision': snapshot['revision'],
        }, format='json')
        assert response.status_code == 201

    assert InfrastructureResource.objects.filter(period_month='2026-11-01').count() == 2


def test_resource_changes_merge_distinct_fields_and_return_conflicting_values(client, base):
    month = '2026-11'
    created = client.post(ROOT + 'resources/', {**resource(), 'month': month}, format='json').data['row']
    url = ROOT + f'resources/{created["id"]}/'

    def patch(values, original):
        return client.patch(url, {'month': month, 'original': original, **values}, format='json')

    assert patch({'host_count': 20}, {'host_count': created['host_count']}).status_code == 200
    merged = patch({'vm_count': 5}, {'vm_count': created['vm_count']})
    assert merged.status_code == 200
    assert (merged.data['row']['host_count'], merged.data['row']['vm_count']) == (20, 5)

    conflict = patch(
        {'host_count': 30, 'remarks': '내 입력'},
        {'host_count': created['host_count'], 'remarks': created['remarks']},
    )
    assert conflict.status_code == 409
    assert conflict.data['fields'] == ['host_count']
    assert conflict.data['row']['host_count'] == 20
    assert conflict.data['row']['remarks'] == ''
    assert DataState.objects.get(pk=1).revision == merged.data['revision']

    resolved = patch({'host_count': 30, 'remarks': '내 입력'}, {'host_count': 20, 'remarks': ''})
    assert resolved.status_code == 200
    assert resolved.data['row']['vm_count'] == 5
    assert resolved.data['row']['remarks'] == '내 입력'

    retried = patch({'host_count': 30, 'remarks': '내 입력'}, {'host_count': 20, 'remarks': ''})
    assert retried.status_code == 200
    assert retried.data['revision'] == resolved.data['revision']


def test_resource_delete_requires_recognizing_changes_to_that_row(client, base):
    month = '2026-11'
    first = client.post(ROOT + 'resources/', {**resource(), 'month': month}, format='json').data['row']
    other = client.post(
        ROOT + 'resources/', {**resource(service='CCS'), 'month': month}, format='json',
    ).data['row']
    url = ROOT + f'resources/{first["id"]}/'
    updated = client.patch(url, {'month': month, 'host_count': 0, 'original': {'host_count': 12}}, format='json')
    assert updated.status_code == 200

    assert client.delete(url, {'month': month, 'updated_at': first['updated_at']}, format='json').status_code == 409
    assert InfrastructureResource.objects.get(pk=first['id']).host_count == 0

    # An edit to the first row does not make the second row's confirmation stale.
    assert client.delete(
        ROOT + f'resources/{other["id"]}/', {'month': month, 'updated_at': other['updated_at']}, format='json',
    ).status_code == 200
    assert client.delete(
        url, {'month': month, 'updated_at': updated.data['row']['updated_at']}, format='json',
    ).status_code == 200


def test_admin_registers_services_for_resource_rows(client, base):
    options_url = ROOT + 'resources/options/'
    assert client.get(options_url).data == {'service': ['HCLOUD', 'CCS'], 'region_code': ['KR', 'NA', 'EU']}

    assert client.post(options_url, {'kind': 'service', 'value': 'hcloud'}, format='json').status_code == 400

    new_service = 'Platform Ops'
    assert client.post(ROOT + 'resources/', resource(service=new_service), format='json').status_code == 400
    assert client.post(options_url, {'kind': 'service', 'value': new_service}, format='json').status_code == 201
    assert client.post(options_url, {'kind': 'service', 'value': 'platform ops'}, format='json').status_code == 400
    region = client.post(ADMIN + 'common/regions/', {'region_name': '신규 리전', 'country_code': 'NA'}, format='json')
    assert region.status_code == 201
    assert new_service in client.get(options_url).data['service']
    created = client.post(ROOT + 'resources/', {
        **resource(region=region.data['id'], service=new_service), 'month': '2026-11',
    }, format='json')
    assert created.status_code == 201 and created.data['row']['service'] == new_service
    assert client.patch(
        ROOT + f"resources/{created.data['row']['id']}/",
        {'month': '2026-11', 'service': 'CCS', 'original': {'service': new_service}}, format='json',
    ).status_code == 200

    client.force_login(get_user_model().objects.create_user(username='option-reader'))
    assert client.get(options_url).status_code == 403
    assert client.post(options_url, {'kind': 'service', 'value': 'Unauthorized'}, format='json').status_code == 403


def test_registry_edits_keep_references_and_delete_only_unused_options(client, base):
    options = ROOT + 'resources/options/'

    def register(kind, value):
        assert client.post(options, {'kind': kind, 'value': value}, format='json').status_code == 201

    def rename(kind, previous, value):
        return client.patch(options, {'kind': kind, 'previous': previous, 'value': value}, format='json')

    def remove(kind, value):
        return client.delete(options, {'kind': kind, 'value': value}, format='json')

    register('service', 'Compute QA')
    region = client.post(ADMIN + 'common/regions/', {'region_name': 'QA 리전', 'country_code': 'NA'}, format='json').data
    row = client.post(ROOT + 'resources/', {
        **resource(region=region['id'], service='Compute QA'), 'month': '2026-11',
    }, format='json').data['row']

    assert rename('service', 'Compute QA', 'Compute Ops').status_code == 200
    saved = InfrastructureResource.objects.get(pk=row['id'])
    assert (saved.service, saved.region.country_code, saved.host_count) == ('Compute Ops', 'NA', row['host_count'])
    assert remove('service', 'Compute Ops').status_code == 400
    assert remove('service', 'CCS').status_code == 204
    assert 'CCS' not in client.get(options).data['service']
    assert client.post(ROOT + 'resources/', resource(service='CCS'), format='json').status_code == 400

    region_url = ADMIN + f"common/regions/{region['id']}/"
    assert client.patch(region_url, {'region_name': '수정된 QA'}, format='json').status_code == 200
    assert client.delete(region_url).status_code == 400
    revision = client.get(ROOT + 'current/?month=2026-11').data['revision']
    assert client.delete(ROOT + f"resources/{row['id']}/", {'month': '2026-11', 'revision': revision}, format='json').status_code == 200
    assert client.delete(region_url).status_code == 204
    assert remove('service', 'Compute Ops').status_code == 204


def test_region_codes_are_fixed_without_rewriting_legacy_regions(client):
    options_url = ROOT + 'resources/options/'
    for method in ('post', 'patch', 'delete'):
        response = getattr(client, method)(options_url, {
            'kind': 'region_code', 'value': 'AP-1', 'previous': 'KR',
        }, format='json')
        assert response.status_code == 400

    regions_url = ADMIN + 'common/regions/'
    assert client.post(regions_url, {'region_name': '미지원', 'country_code': 'AP-1'}, format='json').status_code == 400
    assert client.post(regions_url, {'region_name': '신규 CN', 'country_code': 'CN'}, format='json').status_code == 400
    legacy = Region.objects.create(id=102, region_name='기존 리전', country_code='CN')
    url = f'{regions_url}{legacy.pk}/'
    assert client.patch(url, {'region_name': '기존 리전 수정', 'country_code': 'CN'}, format='json').status_code == 200
    legacy.refresh_from_db()
    assert legacy.country_code == 'CN'
    assert client.patch(url, {'country_code': 'AP-1'}, format='json').status_code == 400
    for code in ('KR', 'NA', 'EU'):
        assert client.patch(url, {'country_code': code}, format='json').status_code == 200
