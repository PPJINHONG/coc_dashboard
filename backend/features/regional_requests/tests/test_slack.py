from datetime import timedelta
from unittest.mock import Mock

import pytest
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.test import APIClient

from features.regional_requests.tests.factories import register_staff

from features.regional_requests import slack
from features.regional_requests.models import RegionalRequestSlackNotification


@pytest.fixture
def request_creation(settings):
    settings.SLACK_REQUEST_NOTIFICATIONS_ENABLED = True
    settings.SLACK_REQUEST_DASHBOARD_URL = "https://dashboard.example"
    client = APIClient()
    client.force_authenticate(get_user_model().objects.create_user(username="slack-request-author"))
    register_staff("운영팀")
    url = "/api/operations/regional_requests/"
    payload = {
        "region": "NA",
        "requester": "운영팀",
        "title": "리전 점검",
        "content_html": "<p>상태 확인</p><p>네트워크 &amp; 스토리지</p>",
        "schedule_start_local": "2026-12-16T03:00",
        "schedule_end_local": "2026-12-16T04:00",
    }

    return client, url, payload


@pytest.mark.django_db
@pytest.mark.parametrize("status", ["in_progress", "completed"])
def test_non_open_creation_and_later_reopening_skip_slack(request_creation, status):
    client, url, payload = request_creation
    result = client.post(url, {**payload, "status": status}, format="json")
    assert result.status_code == 201
    row = result.data["row"]
    assert row["status"] == status
    assert not RegionalRequestSlackNotification.objects.exists()

    reopened = client.patch(f"{url}{row['id']}/", {"status": "open"}, format="json")
    assert reopened.status_code == 200
    assert not RegionalRequestSlackNotification.objects.exists()


@pytest.mark.django_db
def test_request_creation_enqueues_slack_notification(request_creation, settings, monkeypatch):
    client, url, payload = request_creation
    webhook = Mock()
    monkeypatch.setattr(slack, "post_webhook", webhook)
    with transaction.atomic():
        result = client.post(url, payload, format="json")
        assert result.status_code == 201
        assert RegionalRequestSlackNotification.objects.count() == 1
        transaction.set_rollback(True)
    assert not RegionalRequestSlackNotification.objects.exists()

    result = client.post(url, {**payload, "status": "open"}, format="json")
    assert result.status_code == 201
    row = result.data["row"]
    assert client.get(f"{url}{row['id']}/").data["id"] == row["id"]
    assert client.patch(f"{url}{row['id']}/", {"title": "변경"}, format="json").status_code == 200
    webhook.assert_not_called()
    notification = RegionalRequestSlackNotification.objects.get(request_id=row["id"])
    assert "리전 점검" in notification.payload["text"]
    assert "상태 확인\n네트워크 & 스토리지" in notification.payload["text"]
    assert "2026-12-16 20:00 ~ 21:00" in notification.payload["text"]

    assert slack.deliver_next_notification()
    assert not slack.deliver_next_notification()
    outgoing = webhook.call_args.args[1]
    blocks = outgoing["blocks"]
    assert [block["type"] for block in blocks] == ["header", "divider", "section", "section", "section"]
    assert blocks[2]["fields"][0]["text"] == f"티켓 번호\n{row['ticket_number']}"
    assert blocks[2]["fields"][1]["text"] == "요청 리전\nNA"
    assert blocks[3]["text"]["type"] == "plain_text"
    assert f"view=request-{row['id']}|대시보드에서 열기" in blocks[-1]["text"]["text"]
    notification.refresh_from_db()
    assert notification.sent_at and notification.attempts == 1 and notification.next_attempt_at is None

    settings.SLACK_REQUEST_NOTIFICATIONS_ENABLED = False
    assert client.post(url, payload, format="json").status_code == 201
    assert RegionalRequestSlackNotification.objects.count() == 1


@pytest.mark.django_db
def test_slack_retries_limited_requests_and_records_permanent_failures(monkeypatch):
    notification = RegionalRequestSlackNotification.objects.create(request_id=123, payload={"text": "테스트"})
    webhook = Mock(side_effect=[
        slack.SlackDeliveryError("HTTP 429", retryable=True, retry_after=30),
        slack.SlackDeliveryError("HTTP 404"),
    ])
    monkeypatch.setattr(slack, "post_webhook", webhook)
    now = timezone.now()

    assert slack.deliver_next_notification()
    notification.refresh_from_db()
    assert notification.next_attempt_at >= now + timedelta(seconds=30)
    assert not slack.deliver_next_notification()

    notification.next_attempt_at = now
    notification.save(update_fields=["next_attempt_at"])
    assert slack.deliver_next_notification()
    notification.refresh_from_db()
    assert notification.attempts == 2
    assert notification.last_error == "HTTP 404"
    assert notification.next_attempt_at is None
    assert notification.sent_at is None
