import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient


@pytest.mark.django_db
def test_request_schedule_uses_source_and_assigned_regions():
    client = APIClient()
    client.force_login(get_user_model().objects.create_user(username="schedule@example.com"))
    url = "/api/operations/regional_requests/"
    payload = {
        "region": "EU", "assignee_regions": ["KR", "NA"], "requester": "운영팀",
        "title": "점검", "content_html": "<p>점검</p>",
        "schedule_start_local": "2026-11-30T20:00", "schedule_end_local": "2026-11-30T21:00",
    }
    created = client.post(url, payload, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    listing = client.get(url, {"month": row["month"]}).data
    assert listing[0]["assignee_schedules"] == [
        {"region": "KR", "start": "2026-12-01T04:00+09:00", "end": "2026-12-01T05:00+09:00", "start_zone": "KST", "end_zone": "KST"},
        {"region": "NA", "start": "2026-11-30T11:00-08:00", "end": "2026-11-30T12:00-08:00", "start_zone": "PST", "end_zone": "PST"},
    ]
    assert client.get(url, {"month": row["month"], "region": "EU"}).data == []
    for region in ("KR", "NA"):
        assert [item["id"] for item in client.get(url, {"month": row["month"], "region": region}).data] == [row["id"]]
    detail = f"{url}{row['id']}/"
    updated = client.patch(detail, {"assignee_regions": []}, format="json").data["row"]
    assert updated["requested_at"] == row["requested_at"]
    assert updated["schedule_start"] == row["schedule_start"]
    assert updated["assignee_schedules"][0]["start"] == "2026-11-30T20:00+01:00"
    assert updated["assignee_schedules"][0]["start_zone"] == "CET"

    gap = {"region": "NA", "schedule_start_local": "2026-03-08T02:30", "schedule_end_local": "2026-03-08T04:00"}
    response = client.patch(detail, gap, format="json")
    assert response.status_code == 400 and "schedule_start_local" in response.data
    assert client.get(detail).data == updated
    assert client.get(url, {"month": row["month"], "region": "KR"}).data == []


@pytest.mark.django_db
def test_requested_date_controls_month_on_create_and_edit():
    client = APIClient()
    users = get_user_model().objects
    client.force_authenticate(users.create_user(username="request-owner@example.com"))
    url = "/api/operations/regional_requests/"
    created = client.post(url, {
        "region": "NA", "requester": "운영팀", "title": "점검", "content_html": "<p>점검</p>",
        "schedule_start_local": "2026-12-03T20:00", "schedule_end_local": "2026-12-03T21:00",
        "requested_date": "2026-11-30",
    }, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert row["month"] == "2026-11" and row["requested_at"].startswith("2026-11-30T")
    assert [item["id"] for item in client.get(url, {"month": "2026-11"}).data] == [row["id"]]

    detail = f"{url}{row['id']}/"
    invalid = client.patch(detail, {"requested_date": "2026-12-32"}, format="json")
    assert invalid.status_code == 400 and "requested_date" in invalid.data
    other = APIClient()
    other.force_authenticate(users.create_user(username="request-peer@example.com"))
    assert other.patch(detail, {"requested_date": "2026-12-01"}, format="json").status_code == 403
    assert client.get(detail).data["requested_at"] == row["requested_at"]

    updated = client.patch(detail, {"requested_date": "2026-12-01"}, format="json")
    assert updated.status_code == 200, updated.data
    assert updated.data["row"]["month"] == "2026-12"
    assert updated.data["row"]["requested_at"] == "2026-12-01" + row["requested_at"][10:]
    assert updated.data["row"]["schedule_start"] == row["schedule_start"]
    assert client.get(url, {"month": "2026-11"}).data == []
    assert [item["id"] for item in client.get(url, {"month": "2026-12"}).data] == [row["id"]]


@pytest.mark.django_db
def test_request_comments_and_count():
    client = APIClient()
    client.force_login(get_user_model().objects.create_user(username="author@example.com", first_name="작성자"))
    url = "/api/operations/regional_requests/"
    created = client.post(url, {
        "region": "KR", "assignee_regions": ["NA"], "requester": "운영팀",
        "title": "점검", "content_html": "<p>점검</p>",
        "schedule_start_local": "2026-12-01T20:00", "schedule_end_local": "2026-12-01T21:00",
    }, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert row["comment_count"] == 0
    comments = f"{url}{row['id']}/comments/"
    assert client.get(comments).data == []
    assert client.post(comments, {"content": "  "}, format="json").status_code == 400
    assert client.post(comments, {"content": "확인" * 1001}, format="json").status_code == 400
    first = client.post(comments, {"content": "첫 코멘트", "author_name": "다른 사람"}, format="json")
    assert first.status_code == 201, first.data
    assert first.data["comment"]["author_name"] == "작성자"
    assert first.data["comment_count"] == 1
    last = client.post(comments, {"content": "작업 완료"}, format="json")
    assert last.status_code == 201, last.data
    assert last.data["comment_count"] == 2
    assert client.get(comments).data == [first.data["comment"], last.data["comment"]]
    listing = client.get(url, {"month": row["month"], "region": "NA"}).data
    assert listing[0]["comment_count"] == 2
