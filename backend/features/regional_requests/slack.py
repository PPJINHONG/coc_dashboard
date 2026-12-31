import json
import logging
from datetime import timedelta
from html.parser import HTMLParser
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import RegionalRequest, RegionalRequestSlackNotification


logger = logging.getLogger(__name__)
MAX_ATTEMPTS = 6
SUMMARY_LENGTH = 2800
KST = ZoneInfo("Asia/Seoul")
REQUEST_HEADER = "📢 신규 작업 요청이 등록되었습니다."


class _SummaryParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in {"p", "br", "h2", "h3", "li", "tr", "blockquote", "pre"}:
            self.parts.append("\n")
        elif tag in {"td", "th", "img"}:
            self.parts.append(" ")

    def handle_data(self, data):
        self.parts.append(data)


def plain_text(text):
    return {"type": "plain_text", "text": text}


def request_notification_payload(ticket):
    parser = _SummaryParser()
    parser.feed(ticket.content_html)
    parser.close()
    lines = (" ".join(line.split()) for line in "".join(parser.parts).splitlines())
    summary = "\n".join(filter(None, lines)) or "첨부 이미지가 있는 요청입니다."
    if len(summary) > SUMMARY_LENGTH:
        summary = summary[:SUMMARY_LENGTH].rstrip() + "…"

    number = str(ticket.numbering)
    start = ticket.schedule_start.astimezone(KST)
    end = ticket.schedule_end.astimezone(KST)
    end_format = "%H:%M" if start.date() == end.date() else "%Y-%m-%d %H:%M"
    schedule = f"{start:%Y-%m-%d %H:%M} ~ {end.strftime(end_format)}"
    fields = [
        ("티켓 번호", number),
        ("요청 리전", ticket.region),
        ("작업 제목", ticket.title),
        ("요청자", ticket.requester),
        ("예정 작업 시간 (KST)", schedule),
    ]
    return {
        "text": "\n".join([REQUEST_HEADER, *(f"{label}\n{value}" for label, value in fields), f"작업 요청 내용\n{summary}"]),
        "blocks": [
            {"type": "header", "text": plain_text(REQUEST_HEADER)},
            {"type": "divider"},
            {"type": "section", "fields": [plain_text(f"{label}\n{value}") for label, value in fields]},
            {"type": "section", "text": plain_text(f"작업 요청 내용\n{summary}")},
        ],
    }


def enqueue_request_notification(ticket):
    if not settings.SLACK_REQUEST_NOTIFICATIONS_ENABLED or ticket.status != RegionalRequest.STATUS_OPEN:
        return
    RegionalRequestSlackNotification.objects.create(
        request_id=ticket.pk,
        payload=request_notification_payload(ticket),
    )


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


class SlackDeliveryError(Exception):
    def __init__(self, label, *, retryable=False, retry_after=0):
        super().__init__(label)
        self.retryable = retryable
        self.retry_after = retry_after


def post_webhook(url, payload):
    try:
        request = Request(
            url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with build_opener(_NoRedirect).open(request, timeout=5) as response:
            if response.status != 200 or response.read(32).strip() != b"ok":
                raise SlackDeliveryError(f"Unexpected response ({response.status})")
    except HTTPError as error:
        with error:
            retry_header = error.headers.get("Retry-After", "") if error.code == 429 else ""
            retry_after = 0
            if retry_header.isascii() and retry_header.isdigit() and len(retry_header) <= 9:
                retry_after = int(retry_header)
            raise SlackDeliveryError(
                f"HTTP {error.code}",
                retryable=error.code in {408, 429} or 500 <= error.code < 600,
                retry_after=retry_after,
            ) from None
    except (OSError, HTTPException):
        raise SlackDeliveryError("Connection error", retryable=True) from None
    except ValueError:
        raise SlackDeliveryError("Invalid webhook URL") from None


@transaction.atomic
def deliver_next_notification():
    notification = (
        RegionalRequestSlackNotification.objects.select_for_update(skip_locked=True)
        .filter(next_attempt_at__lte=timezone.now())
        .order_by("next_attempt_at", "pk")
        .first()
    )
    if notification is None:
        return False

    notification.attempts += 1
    notification.next_attempt_at = None
    url = f"{settings.SLACK_REQUEST_DASHBOARD_URL}/#tab=regional_requests&view=request-{notification.request_id}"
    message = notification.payload["text"]
    message_blocks = notification.payload.get("blocks") or [{"type": "section", "text": plain_text(message)}]
    payload = {
        "text": message,
        "mrkdwn": False,
        "unfurl_links": False,
        "unfurl_media": False,
        "blocks": [
            *message_blocks,
            {"type": "section", "text": {"type": "mrkdwn", "text": f"<{url}|대시보드에서 열기>"}},
        ],
    }
    try:
        post_webhook(settings.SLACK_REQUEST_WEBHOOK_URL, payload)
    except SlackDeliveryError as error:
        notification.last_error = str(error)
        if error.retryable and notification.attempts < MAX_ATTEMPTS:
            delay = max(error.retry_after, 5 * 2 ** (notification.attempts - 1))
            notification.next_attempt_at = timezone.now() + timedelta(seconds=delay)
        logger.warning(
            "Slack notification for request %s failed (attempt %s, retry %s): %s",
            notification.request_id, notification.attempts, notification.next_attempt_at is not None, error,
        )
    else:
        notification.sent_at = timezone.now()
        notification.last_error = ""
    notification.save(update_fields=["attempts", "next_attempt_at", "sent_at", "last_error"])
    return True
