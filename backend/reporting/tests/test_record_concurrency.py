from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import connection
from rest_framework.test import APIClient

from features.regional_requests.tests.factories import register_staff

from features.board.models import Post
from features.regional_handovers.models import RegionalHandover
from features.regional_notices.models import RegionalNotice
from features.staff.models import StaffAssignment
from reporting.models import DataState, Region


@pytest.fixture
def editors(django_user_model):
    clients = []
    for index, name in enumerate(('먼저 저장한 관리자', '다른 관리자')):
        client = APIClient()
        client.force_authenticate(django_user_model.objects.create_user(
            username=f'record-editor-{index}', first_name=name, is_staff=True,
        ))
        clients.append(client)
    return clients


@pytest.mark.django_db
@pytest.mark.parametrize(('section', 'last_save_wins'), [
    ('regional_notices', True), ('regional_handovers', True),
    ('regional_requests', False), ('resources', False),
])
def test_independent_records_save_and_same_record_follows_section_policy(section, last_save_wins, editors):
    first, second = editors
    region = Region.objects.create(region_name='테스트 리전', country_code='KR')
    starting_revision = DataState.objects.get_or_create(pk=1)[0].revision
    url = f'/api/operations/{section}/'
    month = '2026-11'

    if section == 'regional_notices':
        values = {'region': region.pk, 'scheduled_at': '2026-11-13T14:00:00+09:00',
                  'content': '네트워크 점검', 'category': '정기점검'}
    elif section == 'regional_handovers':
        values = {'region': 'KR', 'priority': 'high', 'status': 'in_progress', 'category': 'issue',
                  'report_headline': '상황 요약', 'content_html': '<p>확인 사항</p>'}
    elif section == 'regional_requests':
        register_staff('운영팀')
        values = {'region': 'KR', 'requester': '운영팀', 'content_html': '<p>작업 요청</p>',
                  'schedule_start_local': '2026-11-13T14:00', 'schedule_end_local': '2026-11-13T15:00'}
    else:
        values = {'region': region.pk, 'host_count': 10, 'month': month}

    def create(client, name):
        body = {**values, ('service' if section == 'resources' else 'title'): name}
        result = client.post(url, {'revision': starting_revision, **body}, format='json')
        assert result.status_code == 201, result.data
        return result.data['row']

    def update(client, row, name):
        body = {'expected_updated_at': row['updated_at']}
        target = f'{url}{row["id"]}/'
        if section == 'resources':
            body.update(month=month, remarks=name, original={'remarks': row['remarks']})
        else:
            body['title'] = name
        return client.patch(target, body, format='json')

    row_a = create(first, 'HCLOUD' if section == 'resources' else '첫 번째 항목')
    row_b = create(second, 'CCS' if section == 'resources' else '두 번째 항목')
    assert row_a['id'] != row_b['id']

    saved_a = update(first, row_a, '첫 번째 항목 수정')
    assert saved_a.status_code == 200, saved_a.data
    saved_b = update(second, row_b, '두 번째 항목 수정')
    assert saved_b.status_code == 200, saved_b.data
    revision_before_last_save = DataState.objects.get(pk=1).revision

    last_save = update(second, row_a, '마지막 편집 내용')
    if last_save_wins:
        assert last_save.status_code == 200, last_save.data
        assert last_save.data['revision'] == revision_before_last_save + 1
        assert second.get(f'{url}{row_a["id"]}/').data['title'] == '마지막 편집 내용'
        stale_delete = first.delete(f'{url}{row_a["id"]}/', {'expected_updated_at': row_a['updated_at']}, format='json')
        assert stale_delete.status_code == 409, stale_delete.data
    else:
        assert last_save.status_code == 409, last_save.data
        assert '먼저 저장한 관리자님이 이 항목을 먼저 수정했습니다.' in last_save.data['detail']
        assert DataState.objects.get(pk=1).revision == revision_before_last_save
        assert update(second, saved_a.data['row'], '최신 버전으로 수정').status_code == 200


@pytest.mark.django_db
def test_staff_accepts_last_save_from_the_same_original_version(editors):
    first, second = editors
    url = '/api/operations/staff/'
    created = first.post(url, {'person': {
        'staff_name': '기존 이름', 'country_code': 'KR',
        'hire_date': '2025-01-01', 'deployment_date': '2025-01-02',
    }}, format='json')
    assert created.status_code == 201, created.data
    original = created.data['person']
    pk = original['id']
    first_save = first.patch(url, {
        'person': {'id': pk, 'staff_name': '첫 번째 수정', 'deployment_date': '2025-02-01'},
    }, format='json')
    assert first_save.status_code == 200, first_save.data

    last_save = second.patch(url, {
        'revision': created.data['revision'],
        'expected_updated_at': original['updated_at'],
        'person': {'id': pk, 'staff_name': '마지막 수정'},
    }, format='json')
    assert last_save.status_code == 200, last_save.data
    assignment = StaffAssignment.objects.select_related('staff').get(pk=pk)
    assert assignment.staff.staff_name == '마지막 수정'
    assert assignment.deployment_date.isoformat() == '2025-02-01'


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize(('url', 'model', 'values', 'content_field'), [
    ('/api/operations/regional_notices/', RegionalNotice, {
        'country_code': 'KR', 'scheduled_at': '2026-11-13T14:00:00+09:00', 'category': '정기점검',
    }, 'content'),
    ('/api/operations/regional_handovers/', RegionalHandover, {
        'region': 'KR', 'priority': 'normal',
    }, 'content_html'),
    ('/api/board/posts/', Post, {}, 'content'),
])
def test_two_authenticated_sessions_can_create_posts_concurrently(django_user_model, url, model, values, content_field):
    revision = DataState.objects.get_or_create(pk=1)[0].revision
    clients = []
    for name in ('alice', 'bob'):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(django_user_model.objects.create_user(username=name, is_staff=True))
        assert client.get('/api/auth/csrf/').status_code == 204
        clients.append((name, client))

    start = Barrier(len(clients))

    def create(name, client):
        try:
            start.wait(timeout=5)
            return client.post(url, {
                **values, 'revision': revision, 'title': f'{name} 제목', content_field: f'{name} 본문',
            }, format='json', HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value)
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=len(clients)) as pool:
        pending = [pool.submit(create, name, client) for name, client in clients]
        for result in pending:
            response = result.result(timeout=10)
            assert response.status_code == 201, response.data

    assert set(model.objects.values_list('title', content_field)) == {
        ('alice 제목', 'alice 본문'), ('bob 제목', 'bob 본문'),
    }
