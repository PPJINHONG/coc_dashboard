from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import connection
from rest_framework.test import APIClient

from features.board.models import Post
from features.regional_handovers.models import RegionalHandover
from features.regional_notices.models import RegionalNotice
from features.staff.models import StaffAssignment
from reporting.models import DataState


@pytest.fixture
def editors(django_user_model):
    clients = []
    for name in ('alice', 'bob'):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(django_user_model.objects.create_user(username=name, is_staff=True))
        assert client.get('/api/auth/csrf/').status_code == 204
        client.credentials(HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value)
        clients.append(client)
    return clients


@pytest.mark.django_db
def test_staff_accepts_last_save_from_the_same_original_revision(editors):
    first, second = editors
    url = '/api/operations/staff/'
    created = first.post(url, {'person': {
        'staff_name': '기존 이름', 'country_code': 'KR',
        'hire_date': '2025-01-01', 'deployment_date': '2025-01-02',
    }}, format='json')
    assert created.status_code == 201, created.data
    revision = created.data['revision']
    pk = created.data['person']['id']
    first_save = first.patch(url, {
        'revision': revision,
        'person': {'id': pk, 'staff_name': '첫 번째 수정', 'deployment_date': '2025-02-01'},
    }, format='json')
    assert first_save.status_code == 200, first_save.data

    last_save = second.patch(url, {
        'revision': revision,
        'person': {'id': pk, 'staff_name': '마지막 수정'},
    }, format='json')
    assert last_save.status_code == 200, last_save.data
    assignment = StaffAssignment.objects.select_related('staff').get(pk=pk)
    assert assignment.staff.staff_name == '마지막 수정'
    assert assignment.deployment_date.isoformat() == '2025-02-01'


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize(('url', 'model', 'content_field', 'values'), [
    ('/api/operations/regional_notices/', RegionalNotice, 'content', {
        'country_code': 'KR', 'scheduled_at': '2026-11-13T14:00:00+09:00', 'category': '정기점검',
    }),
    ('/api/operations/regional_handovers/', RegionalHandover, 'content_html', {
        'region': 'KR', 'priority': 'high', 'status': 'in_progress', 'category': 'issue',
        'report_headline': '상황 요약',
    }),
    ('/api/board/posts/', Post, 'content', {}),
])
def test_two_authenticated_sessions_can_create_posts_concurrently(editors, url, model, content_field, values):
    revision = DataState.objects.get_or_create(pk=1)[0].revision
    start = Barrier(len(editors))

    def create(index, client):
        try:
            start.wait(timeout=5)
            return client.post(url, {
                **values, 'revision': revision, 'title': f'제목 {index}', content_field: f'본문 {index}',
            }, format='json')
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=len(editors)) as pool:
        pending = [pool.submit(create, index, client) for index, client in enumerate(editors)]
        for result in pending:
            response = result.result(timeout=10)
            assert response.status_code == 201, response.data

    assert set(model.objects.values_list('title', content_field)) == {(f'제목 {index}', f'본문 {index}') for index in range(len(editors))}
