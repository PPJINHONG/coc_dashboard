import pytest
from rest_framework.test import APIClient


@pytest.mark.django_db
def test_work_result_flow(django_user_model):
    api = APIClient()
    url = '/api/db-admin/work_results/ticket/KR/'
    current = '/api/operations/current/?month=2026-11'
    admin = django_user_model.objects.create_user(username='test-manager', is_staff=True)
    api.force_authenticate(user=admin)
    data = {'month': '2026-11', 'revision': api.get(current).data['revision'], 'total': 10, 'completed': 11}
    assert api.put(url, data, format='json').status_code == 400
    data.update(completed=7, notes='테스트')
    assert api.put(url.replace('KR', 'JP'), data, format='json').status_code == 400
    response = api.put(url, data, format='json')
    assert response.status_code == 200, response.data
    assert api.put(url, data, format='json').status_code == 409
    data.update(revision=response.data['revision'], completed=0, total=0)
    response = api.put(url, data, format='json')
    assert response.status_code == 200, response.data
    data.update(revision=response.data['revision'])
    api.force_authenticate(user=django_user_model.objects.create_user(username='test-reader'))
    assert api.get(current).data['work_results'][0]['completed'] == 0
    assert api.get(current.replace('11', '12')).data['work_results'] == []
    assert api.delete(url, data, format='json').status_code == 403
    api.force_authenticate(user=admin)
    assert api.delete(url, data, format='json').status_code == 200
    assert api.get(current).data['work_results'] == []


@pytest.mark.django_db
def test_batch_conflicts_only_when_the_same_result_changed(django_user_model):
    first, second = APIClient(), APIClient()
    first.force_authenticate(django_user_model.objects.create_user(
        username='first-manager', first_name='먼저 저장한 관리자', is_staff=True,
    ))
    second.force_authenticate(django_user_model.objects.create_user(username='second-manager', is_staff=True))
    current = '/api/operations/current/?month=2026-11'
    url = '/api/db-admin/work_results/'
    kr = {'category': 'ticket', 'country_code': 'KR', 'total': 10, 'completed': 8, 'expected_updated_at': None}
    eu = {**kr, 'country_code': 'EU'}
    body = {'month': '2026-11', 'revision': first.get(current).data['revision']}

    assert first.put(url, {**body, 'changes': [kr]}, format='json').status_code == 200
    assert second.put(url, {**body, 'changes': [eu]}, format='json').status_code == 200
    assert second.put(url, {**body, 'changes': [kr]}, format='json').status_code == 409
    rows = {row['country_code']: row for row in first.get(current).data['work_results']}
    kr['expected_updated_at'] = rows['KR']['updated_at']
    eu['expected_updated_at'] = rows['EU']['updated_at']

    assert first.put(url, {**body, 'changes': [{**kr, 'completed': 9}]}, format='json').status_code == 200
    conflict = second.put(url, {**body, 'changes': [{**eu, 'completed': 7}, {**kr, 'completed': 7}]}, format='json')
    assert conflict.status_code == 409, conflict.data
    assert '먼저 저장한 관리자님이 이 항목을 먼저 수정했습니다.' in conflict.data['detail']
    rows = {row['country_code']: row for row in second.get(current).data['work_results']}
    assert (rows['KR']['completed'], rows['EU']['completed']) == (9, 8)
    assert second.put(url, {**body, 'changes': [{**eu, 'completed': 7}]}, format='json').status_code == 200


@pytest.mark.django_db
def test_incident_batch_is_atomic(django_user_model):
    api = APIClient()
    api.force_authenticate(user=django_user_model.objects.create_user(username='manager', is_staff=True))
    current = '/api/operations/current/?month=2026-11'
    url = '/api/db-admin/work_results/'
    incident = {'category': 'incident', 'country_code': 'NA', 'total': 8, 'completed': 5, 'notes': '첫째 줄\n둘째 줄'}
    ticket = {**incident, 'category': 'ticket', 'country_code': 'KR', 'completed': 9}
    body = {'month': '2026-11', 'revision': api.get(current).data['revision'], 'changes': [incident, ticket]}
    assert api.put(url, body, format='json').status_code == 400
    assert api.get(current).data['work_results'] == []
    ticket['completed'] = 8
    incident['human_error_count'] = 9
    assert api.put(url, body, format='json').status_code == 400
    incident['human_error_count'] = 2
    ticket['human_error_count'] = 0
    assert api.put(url, body, format='json').status_code == 400
    ticket.pop('human_error_count')
    ticket['human_error_notes'] = '잘못된 항목'
    assert api.put(url, body, format='json').status_code == 400
    ticket.pop('human_error_notes')
    incident['human_error_notes'] = '작업 순서 재확인\n교대 시 공유'
    response = api.put(url, body, format='json')
    assert response.status_code == 200
    assert api.put(url, body, format='json').status_code == 409
    body.update(revision=response.data['revision'], changes=[{**ticket, 'delete': True}])
    assert api.put(url, body, format='json').status_code == 200
    remaining, = api.get(current).data['work_results']
    assert {key: remaining[key] for key in incident} == incident

    # 기존 클라이언트가 새 필드를 생략하면 저장된 비고를 유지합니다.
    legacy_update = {key: value for key, value in incident.items() if key != 'human_error_notes'}
    body.update(revision=api.get(current).data['revision'], changes=[legacy_update])
    response = api.put(url, body, format='json')
    assert response.status_code == 200
    assert api.get(current).data['work_results'][0]['human_error_notes'] == incident['human_error_notes']
    body.update(revision=response.data['revision'], changes=[{**incident, 'human_error_notes': ''}])
    assert api.put(url, body, format='json').status_code == 200
    assert api.get(current).data['work_results'][0]['human_error_notes'] == ''


@pytest.mark.django_db
def test_report_notes_are_limited_to_two_lines(django_user_model):
    from .models import WorkResult

    api = APIClient()
    api.force_authenticate(user=django_user_model.objects.create_user(username='note-manager', is_staff=True))
    current = '/api/operations/current/?month=2026-11'
    url = '/api/db-admin/work_results/incident/KR/'
    data = {'month': '2026-11', 'revision': api.get(current).data['revision'], 'total': 10, 'completed': 9}
    line = '가' * 26

    for field in ('notes', 'human_error_notes'):
        for value in (line * 2 + '가', f'{line}\n{line}가', '하나\n둘\n셋'):
            response = api.put(url, {**data, field: value}, format='json')
            assert response.status_code == 400
            assert field in response.data

    data.update(notes=line * 2, human_error_notes=f'{line}\n{line}')
    response = api.put(url, data, format='json')
    assert response.status_code == 200, response.data

    legacy_note = '이전 비고\n두 번째 줄\n세 번째 줄'
    WorkResult.objects.filter(period_month='2026-11-01', country_code='KR', category='incident').update(notes=legacy_note)
    response = api.put(url, {**data, 'revision': response.data['revision'], 'notes': legacy_note, 'completed': 10}, format='json')
    assert response.status_code == 200, response.data
    assert api.get(current).data['work_results'][0]['notes'] == legacy_note
