from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from reporting.models import month_first_day_check


class RegionalHandoverQuerySet(models.QuerySet):
    def for_month(self, month):
        return self.filter(
            Q(handover_date__year=month.year, handover_date__month=month.month) |
            Q(handover_date__isnull=True, period_month=month) |
            Q(handover_date__isnull=True, period_month__isnull=True,
              created_at__year=month.year, created_at__month=month.month),
        )


class RegionalHandover(models.Model):
    REGION_CHOICES = (("KR", "KR"), ("EU", "EU"), ("NA", "NA"))
    PRIORITY_NORMAL = "normal"
    PRIORITY_HIGH = "high"
    PRIORITY_CHOICES = (
        (PRIORITY_HIGH, "리포트"),
        (PRIORITY_NORMAL, "일반"),
    )
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_CHOICES = (
        (STATUS_IN_PROGRESS, "진행 중"),
        (STATUS_COMPLETED, "완료"),
    )
    CATEGORY_CHOICES = (
        ("issue", "이슈"),
        ("notice", "공지"),
    )

    region = models.CharField(max_length=2, choices=REGION_CHOICES, db_index=True)
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default=PRIORITY_NORMAL, db_default=PRIORITY_NORMAL)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default=STATUS_IN_PROGRESS, db_default=STATUS_IN_PROGRESS, db_index=True)
    category = models.CharField(max_length=10, choices=CATEGORY_CHOICES, default="issue", db_default="issue")
    period_month = models.DateField(null=True, blank=True, db_index=True, db_comment="리포트 기준 월(그 달 1일)")
    handover_date = models.DateField(null=True, blank=True, db_index=True, db_comment="사용자가 지정한 핸드오버 생성일")
    title = models.CharField(max_length=200)
    report_headline = models.CharField(max_length=200, blank=True, default="", db_default="")
    content_html = models.TextField()
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_regional_handovers",
    )
    author_name = models.CharField(max_length=150)
    author_username = models.CharField(max_length=150, blank=True, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True, db_default=models.functions.Now(), db_index=True)
    updated_at = models.DateTimeField(auto_now=True, db_default=models.functions.Now())
    objects = RegionalHandoverQuerySet.as_manager()

    class Meta:
        db_table = "ops_regional_handovers"
        db_table_comment = "권역별 상시 핸드오버 기록"
        ordering = ["-updated_at", "-id"]
        constraints = [
            month_first_day_check("regional_handover_month_first_day"),
            models.CheckConstraint(condition=Q(region__in=["KR", "EU", "NA"]), name="regional_handover_valid_region"),
            models.CheckConstraint(condition=Q(priority__in=["normal", "high"]), name="regional_handover_valid_priority"),
            models.CheckConstraint(condition=Q(status__in=["in_progress", "completed"]), name="regional_handover_valid_status"),
            models.CheckConstraint(condition=Q(category__in=["issue", "notice"]), name="regional_handover_valid_category"),
        ]

    @property
    def effective_date(self):
        if self.handover_date:
            return self.handover_date
        created_date = timezone.localdate(self.created_at)
        if self.period_month and self.period_month != created_date.replace(day=1):
            return self.period_month
        return created_date

    @property
    def effective_month(self):
        return self.effective_date.replace(day=1)


class RegionalHandoverImage(models.Model):
    uploader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="regional_handover_images",
    )
    handover = models.ForeignKey(
        RegionalHandover,
        on_delete=models.CASCADE,
        related_name="images",
        null=True,
        blank=True,
    )
    file = models.ImageField(upload_to="regional_handovers/%Y/%m/")
    original_name = models.CharField(max_length=255, blank=True, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True, db_default=models.functions.Now())

    class Meta:
        db_table = "ops_regional_handover_images"
        db_table_comment = "권역별 핸드오버 본문 이미지"
        ordering = ["created_at", "id"]


class WorkProgress(models.Model):
    period_month = models.DateField(unique=True)
    content_html = models.TextField(blank=True, default="")
    version = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "ops_work_progress"
        db_table_comment = "월별 주요업무 추진현황"
        constraints = [month_first_day_check("work_progress_month_first_day")]


class WorkProgressImage(models.Model):
    period_month = models.DateField(db_index=True)
    uploader = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    document = models.ForeignKey(WorkProgress, on_delete=models.CASCADE, related_name="images", null=True)
    file = models.ImageField(upload_to="work_progress/%Y/%m/")
    original_name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ops_work_progress_images"
