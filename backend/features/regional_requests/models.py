from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from reporting.models import month_first_day_check


class RegionalRequest(models.Model):
    STATUS_OPEN = "open"
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_CHOICES = [
        (STATUS_OPEN, "Open"),
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_COMPLETED, "Completed"),
    ]
    TIMEZONE_CHOICES = [("UTC", "미국 (UTC)"), ("KST", "한국 (KST)"), ("CET", "유럽 (CET)"),
                        ("Europe/Berlin", "유럽 (CET/CEST)"), ("America/Los_Angeles", "북미 (PST/PDT)")]
    REGION_CHOICES = (("KR", "KR"), ("NA", "NA"), ("EU", "EU"))
    ASSIGNEE_REGION_CHOICES = ("KR", "NA", "EU")

    period_month = models.DateField(db_index=True, db_comment="요청일 기준 월(그 달 1일)")
    region = models.CharField(max_length=2, choices=REGION_CHOICES)
    title = models.CharField(max_length=200)
    content_html = models.TextField()
    requester = models.CharField(max_length=200)
    requested_at = models.DateTimeField(default=timezone.now, db_index=True)
    schedule_timezone = models.CharField(max_length=32, choices=TIMEZONE_CHOICES)
    schedule_start = models.DateTimeField(db_index=True)
    schedule_end = models.DateTimeField()
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default=STATUS_OPEN, db_default=STATUS_OPEN)
    assignee_regions = models.JSONField(default=list, db_default=[])
    assignee_name = models.CharField(max_length=200, blank=True, default="", db_default="")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_regional_requests",
    )
    author_name = models.CharField(max_length=150)
    author_username = models.CharField(max_length=150, blank=True, default="", db_default="")
    updated_at = models.DateTimeField(auto_now=True, db_default=models.functions.Now())

    class Meta:
        db_table = "ops_regional_requests"
        db_table_comment = "요청일 기준 월별 권역 요청작업 티켓"
        ordering = ["-period_month", "schedule_start", "id"]
        constraints = [
            month_first_day_check("regional_request_month_first_day"),
            models.CheckConstraint(condition=Q(region__in=["KR", "NA", "EU"]), name="regional_request_valid_region"),
            models.CheckConstraint(condition=Q(schedule_end__gt=F("schedule_start")), name="regional_request_schedule_order"),
            models.CheckConstraint(condition=Q(status__in=["open", "in_progress", "completed"]), name="regional_request_valid_status"),
            models.CheckConstraint(condition=Q(schedule_timezone__in=["UTC", "KST", "CET", "Europe/Berlin", "America/Los_Angeles"]), name="regional_request_valid_timezone"),
        ]


class RegionalRequestImage(models.Model):
    uploader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="regional_request_images",
    )
    request = models.ForeignKey(
        RegionalRequest,
        on_delete=models.CASCADE,
        related_name="images",
        null=True,
        blank=True,
    )
    file = models.ImageField(upload_to="regional_requests/%Y/%m/")
    original_name = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True, db_default=models.functions.Now())

    class Meta:
        db_table = "ops_regional_request_images"
        db_table_comment = "권역 요청작업 본문 이미지"
        ordering = ["created_at", "id"]


class RegionalRequestComment(models.Model):
    request = models.ForeignKey(RegionalRequest, on_delete=models.CASCADE, related_name="comments")
    author_name = models.CharField(max_length=150)
    content = models.CharField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True, db_default=models.functions.Now())

    class Meta:
        db_table = "ops_regional_request_comments"
        db_table_comment = "권역 요청작업 코멘트"
        ordering = ["created_at", "id"]


class RegionalRequestSlackNotification(models.Model):
    request_id = models.PositiveBigIntegerField(unique=True)
    payload = models.JSONField()
    attempts = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(default=timezone.now, null=True, db_index=True)
    sent_at = models.DateTimeField(null=True)
    last_error = models.CharField(max_length=80, blank=True)


class RegionalRequestTicketNumber(models.Model):
    # Keep the assignment when a ticket is deleted so it can be restored without renumbering.
    request = models.OneToOneField(
        RegionalRequest, primary_key=True, on_delete=models.DO_NOTHING,
        db_constraint=False, related_name="numbering",
    )
    month = models.DateField()
    sequence = models.PositiveBigIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["month", "sequence"], name="regional_request_unique_ticket_number"),
        ]

    def __str__(self):
        return f"{self.month:%Y%m}-{self.sequence:02d}"
