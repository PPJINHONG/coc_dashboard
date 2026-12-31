import pytest
from rest_framework.test import APIClient

from features.staff.models import StaffAssignment
from reporting.models import StaffMember

from .factories import register_staff


@pytest.mark.django_db
def test_request_people_must_be_on_staff_on_create_and_edit(django_user_model):
    client = APIClient()
    client.force_authenticate(django_user_model.objects.create_user(username="writer", first_name="김지훈"))
    register_staff("홍길동", "김민지")
    StaffMember.objects.create(staff_name="미배치")
    url = "/api/operations/regional_requests/"
    payload = {
        "region": "KR", "title": "점검", "content_html": "<p>점검</p>",
        "schedule_start_local": "2026-12-11T09:00", "schedule_end_local": "2026-12-11T10:00",
        "requester": "홍길동", "assignee_name": "",
    }
    invalid = [{"requester": ""}, {"requester": "미배치"}, {"assignee_name": "임의 이름"}]
    for change in invalid:
        response = client.post(url, {**payload, **change}, format="json")
        assert response.status_code == 400 and next(iter(change)) in response.data

    created = client.post(url, payload, format="json")
    assert created.status_code == 201, created.data
    assert created.data["row"]["assignee_name"] == ""
    row = created.data["row"]
    assert row["author_name"] == "김지훈" and row["created_at"]
    path = f'{url}{created.data["row"]["id"]}/'
    for change in invalid:
        response = client.patch(path, change, format="json")
        assert response.status_code == 400 and next(iter(change)) in response.data

    response = client.patch(path, {"requester": "김민지", "assignee_name": "홍길동"}, format="json")
    assert response.status_code == 200, response.data
    assert response.data["row"]["assignee_name"] == "홍길동"
    assert response.data["row"]["created_at"] == row["created_at"]
    assert client.get(path).data["author_name"] == "김지훈"
    StaffAssignment.objects.filter(staff__staff_name="홍길동").delete()
    assert client.patch(path, {"assignee_name": "홍길동"}, format="json").status_code == 400
    assert client.patch(path, {"assignee_name": ""}, format="json").status_code == 200
