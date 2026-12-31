import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from features.regional_notices.models import RegionalNotice
from reporting.models import Region


@pytest.fixture
def admin_client(db):
    admin = get_user_model().objects.create_user(
        username="notice-admin@example.com",
        first_name="공지 관리자",
        is_staff=True,
    )
    client = APIClient()
    client.force_login(admin)
    return client


@pytest.fixture
def region(db):
    return Region.objects.create(region_name="KR 테스트", country_code="KR")


def notice_values(region):
    return {
        "region": region.pk,
        "scheduled_at": "2026-11-13T14:00:00+09:00",
        "title": "네트워크 장비 점검",
        "content": "이중화 상태를 확인하고 장비를 순차 점검합니다.",
        "category": "정기점검",
    }


@pytest.mark.django_db
def test_admin_creates_updates_and_deletes_notice_in_feature_api(admin_client, region):
    created = admin_client.post(
        "/api/operations/regional_notices/",
        {"revision": 0, **notice_values(region)},
        format="json",
    )
    assert created.status_code == 201, created.data
    assert created.data["row"]["author"] == "공지 관리자"
    assert created.data["row"]["country_code"] == "KR"
    assert created.data["row"]["scheduled_end_at"] is None
    created_at = created.data["row"]["created_at"]
    assert created_at
    notice_id = created.data["row"]["id"]

    listed = admin_client.get("/api/operations/regional_notices/?month=2026-11")
    assert listed.status_code == 200
    assert [row["id"] for row in listed.data] == [notice_id]
    assert listed.data[0]["created_at"] == created_at

    updated = admin_client.patch(
        f"/api/operations/regional_notices/{notice_id}/",
        {"revision": created.data["revision"], "title": "수정된 작업공지"},
        format="json",
    )
    assert updated.status_code == 200, updated.data
    assert updated.data["row"]["title"] == "수정된 작업공지"
    assert updated.data["row"]["created_at"] == created_at

    deleted = admin_client.delete(
        f"/api/operations/regional_notices/{notice_id}/",
        {"revision": updated.data["revision"]},
        format="json",
    )
    assert deleted.status_code == 200
    assert RegionalNotice.objects.count() == 0

    rows = admin_client.get("/api/operations/logs/", {"section": "regional_notices"}).data["results"]
    assert [row["action"] for row in rows] == ["delete", "update", "create"]
    assert all(row["actor_name"] == "공지 관리자" for row in rows)
    assert "네트워크 장비 점검" in rows[2]["summary"]
    assert rows[2]["changes"][0]["after"]["content"] == notice_values(region)["content"]
    change = rows[1]["changes"][0]
    assert change["before"]["title"] == "네트워크 장비 점검"
    assert change["after"]["title"] == "수정된 작업공지"
    assert rows[0]["changes"][0]["before"]["title"] == "수정된 작업공지"


@pytest.mark.django_db
@pytest.mark.parametrize("legacy", [False, True])
def test_user_can_delete_own_notice_without_edit_permission(region, legacy):
    users = get_user_model().objects
    user = users.create_user(username="notice-user@example.com", first_name="작성자")
    client = APIClient()
    client.force_login(user)
    assert client.get("/api/operations/regional_notices/?month=2026-11").status_code == 200
    url = "/api/operations/regional_notices/"
    created = client.post(url, {"revision": 0, **notice_values(region)}, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert row["author"] == "작성자"
    assert row["can_edit"] is False
    assert row["can_delete"] is True
    if legacy:
        RegionalNotice.objects.filter(pk=row["id"]).update(author_user=None)
    assert client.get(url, {"month": row["month"]}).data == [row]
    detail = f"{url}{row['id']}/"
    revision = {"revision": created.data["revision"]}
    assert client.patch(detail, {**revision, "title": "수정"}, format="json").status_code == 403
    other = APIClient()
    other.force_login(users.create_user(username="notice-other@example.com", first_name="작성자"))
    assert other.get(detail).data["can_delete"] is False
    assert other.delete(detail, revision, format="json").status_code == 403
    assert client.delete(detail, revision, format="json").status_code == 200
    assert not RegionalNotice.objects.filter(pk=row["id"]).exists()


@pytest.mark.django_db
@pytest.mark.parametrize("bypass", [False, True])
def test_anonymous_cannot_publish_notice(settings, region, bypass):
    settings.DEVELOPMENT_AUTH_BYPASS = bypass
    response = APIClient().post(
        "/api/operations/regional_notices/",
        {"revision": 0, **notice_values(region)},
        format="json",
    )
    assert response.status_code == 403
    assert not RegionalNotice.objects.exists()


def test_notice_db_section_is_removed(admin_client):
    assert admin_client.put(
        "/api/db-admin/sections/regional_notices/",
        {"revision": 0, "month": "2026-11", "rows": []},
        format="json",
    ).status_code == 400


@pytest.mark.django_db
def test_notice_requires_requested_fields(admin_client, region):
    values = notice_values(region)
    values["title"] = ""
    response = admin_client.post(
        "/api/operations/regional_notices/",
        {"revision": 0, **values},
        format="json",
    )
    assert response.status_code == 400
    assert RegionalNotice.objects.count() == 0


@pytest.mark.parametrize(("country", "local", "expected"), [
    ("EU", "2026-11-30T20:00", "2026-12-01T04:00:00+09:00"),
    ("EU", "2026-07-31T20:00", "2026-08-01T03:00:00+09:00"),
    ("NA", "2026-07-31T20:00", "2026-08-01T12:00:00+09:00"),
    ("KR", "2026-11-01T00:00", "2026-11-01T00:00:00+09:00"),
])
def test_country_notice_without_master_region_uses_kst_month(admin_client, country, local, expected):
    url = "/api/operations/regional_notices/"
    payload = {"country_code": country, "scheduled_local": local, "title": "점검", "content": "작업", "category": "점검"}
    response = admin_client.post(url, {"revision": 0, **payload}, format="json")
    assert response.status_code == 201, response.data
    row = response.data["row"]
    assert row["country_code"] == country
    assert row["scheduled_at"] == expected
    assert row["month"] == expected[:7]
    assert not Region.objects.exists()
    assert admin_client.get(url, {"month": row["month"], "country": country}).data == [row]


def test_notice_schedule_validates_both_ends_and_keeps_start_month(admin_client):
    url = "/api/operations/regional_notices/"
    payload = {
        "country_code": "EU",
        "scheduled_local": "2026-11-30T15:00",
        "title": "점검",
        "content": "작업",
        "category": "점검",
    }
    invalid = admin_client.post(url, {**payload, "scheduled_end_local": "2026-11-30T14:00"}, format="json")
    assert invalid.status_code == 400
    assert "scheduled_end_local" in invalid.data

    created = admin_client.post(url, {**payload, "scheduled_end_local": "2026-11-30T17:00"}, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert row["scheduled_at"] == "2026-11-30T23:00:00+09:00"
    assert row["scheduled_end_at"] == "2026-12-01T01:00:00+09:00"
    assert row["month"] == "2026-11"

    detail = f"{url}{row['id']}/"
    invalid = admin_client.patch(detail, {"scheduled_local": "2026-11-30T18:00"}, format="json")
    assert invalid.status_code == 400
    assert admin_client.get(detail).data == row

    updated = admin_client.patch(detail, {"scheduled_end_local": "2026-11-30T18:00"}, format="json")
    assert updated.status_code == 200, updated.data
    assert updated.data["row"]["scheduled_end_at"] == "2026-12-01T02:00:00+09:00"


def test_common_notice_uses_kst_and_has_its_own_filter(admin_client):
    url = "/api/operations/regional_notices/"
    values = {
        "country_code": "COMMON",
        "scheduled_local": "2026-11-13T14:00",
        "scheduled_end_local": "2026-11-13T15:00",
        "title": "전체 리전 점검",
        "content": "공통 작업",
        "category": "점검",
    }
    regional = admin_client.post(url, {**values, "country_code": "KR"}, format="json")
    assert regional.status_code == 201, regional.data
    created = admin_client.post(url, values, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert row["region"] is None
    assert row["region_name"] == "공통 공지"
    assert row["scheduled_at"] == "2026-11-13T14:00:00+09:00"
    assert row["scheduled_end_at"] == "2026-11-13T15:00:00+09:00"
    assert admin_client.get(url, {"month": "2026-11", "country": "COMMON"}).data == [row]
    assert admin_client.get(url, {"month": "2026-11", "country": "KR"}).data == [regional.data["row"]]


def test_notice_resources(admin_client, settings, tmp_path):
    import json
    from django.core.files.uploadedfile import SimpleUploadedFile

    settings.MEDIA_ROOT = tmp_path
    url = "/api/operations/regional_notices/"
    payload = {
        "country_code": "KR", "scheduled_at": "2026-11-13T14:00:00+09:00",
        "category": "점검", "title": "관련 공지", "content": "점검 안내",
    }
    first = admin_client.post(url, payload, format="json").data["row"]
    assert first["attachments"] == [] and first["related_ids"] == []
    values = {**payload, "related_ids": [first["id"]], "related_url": "https://example.org/"}
    response = admin_client.post(url, {
        "payload": json.dumps(values),
        "files": [SimpleUploadedFile("test.txt", b"hello"), SimpleUploadedFile("a.txt", b"a")],
    }, format="multipart")
    assert response.status_code == 201, response.data
    row = response.data["row"]
    detail = f'{url}{row["id"]}/'
    key = row["attachments"][0]["id"]
    download = f'{detail}files/{key}/'
    assert b"".join(admin_client.get(download).streaming_content) == b"hello"
    assert admin_client.get(f'{url}{first["id"]}/files/{key}/').status_code == 404
    assert admin_client.patch(detail, {"title": "updated"}, format="json").data["row"]["attachments"] == row["attachments"]
    changed = admin_client.patch(detail, {"payload": '{"related_ids":[]}', "remove_files": key}, format="multipart")
    assert changed.data["row"]["attachments"] == row["attachments"][1:]
    assert changed.data["row"]["related_ids"] == []
    assert admin_client.get(download).status_code == 404
    assert admin_client.patch(detail, {"related_url": "javascript:alert(1)"}, format="json").status_code == 400


def test_calendar_includes_overlapping_notices(admin_client):
    url = "/api/operations/regional_notices/"
    for start, end in [("09-01", "11-03"), ("10-31", "11-01"), ("12-02", "12-03"), ("12-15", "12-16")]:
        result = admin_client.post(url, {
            "country_code": "KR", "title": start, "content": "설명", "category": "점검",
            "scheduled_at": f"2026-{start}T12:00:00+09:00",
            "scheduled_end_at": f"2026-{end}T13:00:00+09:00",
        }, format="json")
        assert result.status_code == 201
    assert not admin_client.get(url + "?month=2026-11").data
    rows = admin_client.get(url + "?month=2026-11&calendar=1").data
    assert [row["title"] for row in rows] == ["09-01", "10-31", "12-02"]


def test_notice_body_spacing_and_inline_images(admin_client, settings, tmp_path):
    import json
    from io import BytesIO

    from django.core.files.uploadedfile import SimpleUploadedFile
    from PIL import Image

    settings.MEDIA_ROOT = tmp_path
    url = "/api/operations/regional_notices/"
    text = "  📌  안내\n\n\n  세부  내용  \n"
    payload = {
        "country_code": "KR", "scheduled_at": "2026-11-13T14:00:00+09:00",
        "category": "점검", "title": "사진 공지", "content": text,
        "inline_images": [{"offset": 3}],
    }
    def create(data):
        return admin_client.post(url, {
            "payload": json.dumps(payload),
            "inline_files": SimpleUploadedFile("photo.png", data, content_type="image/png"),
        }, format="multipart")

    assert create(b"not a png").status_code == 400
    stream = BytesIO()
    Image.new("RGB", (2, 2)).save(stream, "PNG")
    result = create(stream.getvalue())
    assert result.status_code == 201, result.data
    row = result.data["row"]
    assert row["content"] == text
    item, = row["attachments"]
    assert item["offset"] == 3
    detail = f'{url}{row["id"]}/'
    photo = f'{detail}files/{item["id"]}/'
    response = admin_client.get(photo)
    assert response["Content-Type"] == "image/png"
    assert response["Content-Disposition"].startswith("inline")
    assert b"".join(response.streaming_content) == stream.getvalue()

    moved = {"content": "\n" + text, "inline_images": [{"id": item["id"], "offset": 4}]}
    assert admin_client.patch(detail, moved, format="json").status_code == 200
    saved = admin_client.get(detail).data
    assert saved["content"] == moved["content"]
    assert saved["attachments"] == [{**item, "offset": 4}]
    assert admin_client.post(url, {**payload, **moved}, format="json").status_code == 400
    assert admin_client.patch(detail, {"inline_images": []}, format="json").status_code == 200
    assert admin_client.get(photo).status_code == 404
    assert admin_client.patch(detail, {"content": " \n "}, format="json").status_code == 400


def test_notice_related_across_months(admin_client):
    from datetime import date, datetime, timedelta, timezone

    from features.regional_handovers.models import RegionalHandover
    from features.regional_requests.models import RegionalRequest

    url = "/api/operations/regional_notices/"
    start = datetime(2027, 1, 2, tzinfo=timezone.utc)
    ticket = RegionalRequest.objects.create(
        period_month=date(2026, 12, 1), region="EU", title="유럽 요청", requester="운영팀",
        schedule_timezone="UTC", schedule_start=start, schedule_end=start + timedelta(hours=1),
    )
    incident = RegionalHandover.objects.create(
        handover_date=date(2027, 1, 3), period_month=date(2026, 12, 1), region="NA", title="장애",
    )
    other = RegionalHandover.objects.create(handover_date=date(2027, 1, 3), region="KR", category="notice")
    values = {
        "country_code": "KR", "scheduled_at": "2026-11-13T14:00:00+09:00",
        "category": "정기점검", "title": "네트워크 장비 점검", "content": "점검 안내",
    }
    notice = admin_client.post(url, values, format="json").data["row"]
    options = url + "related/"
    for month, kind, target in [
        ("2026-11", "notice", notice["id"]), ("2026-12", "request", ticket.pk), ("2027-01", "incident", incident.pk),
    ]:
        rows = admin_client.get(options, {"month": month}).data
        assert [(row["kind"], row["id"], row["month"]) for row in rows] == [(kind, target, month)]

    payload = {
        **values, "scheduled_at": "2027-02-01T09:00:00+09:00",
        "related_ids": [notice["id"]], "related_request_ids": [ticket.pk], "related_incident_ids": [incident.pk],
    }
    created = admin_client.post(url, payload, format="json")
    assert created.status_code == 201, created.data
    row = created.data["row"]
    assert [item["title"] for item in row["related_items"]] == [notice["title"], ticket.title, incident.title]
    assert admin_client.get(url, {"month": "2027-02"}).data[0]["related_items"] == row["related_items"]
    detail = f'{url}{row["id"]}/'
    for invalid in [{"related_ids": [row["id"]]}, {"related_incident_ids": [other.pk]},
                    {"related_request_ids": [ticket.pk, ticket.pk]}, {"related_request_ids": [ticket.pk + 100]}]:
        assert admin_client.patch(detail, invalid, format="json").status_code == 400
    changed = admin_client.patch(detail, {"related_incident_ids": []}, format="json").data["row"]
    assert changed["related_items"] == row["related_items"][:2]
    assert admin_client.get(detail).data["related_items"] == changed["related_items"]
