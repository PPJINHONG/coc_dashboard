from django.conf import settings
from django.db import models

from core.roles import can_modify_owned_record, can_write
from reporting.models import CurrentRow, Region, month_first_day_check


NOTICE_COUNTRIES = ("COMMON", "KR", "NA", "EU")


class RegionalNotice(CurrentRow):
    # Older notices retain their selected master region. New notices select a country directly.
    region = models.ForeignKey(Region, null=True, blank=True, on_delete=models.PROTECT)
    country_code = models.CharField(max_length=6, null=True, blank=True)

    @property
    def country(self):
        return self.country_code or self.region.country_code

    @property
    def region_name(self):
        if self.country_code == "COMMON":
            return "공통 공지"
        return self.region.region_name if self.region_id else self.country_code

    scheduled_at = models.DateTimeField(db_index=True, db_comment="작업 일정(KST)")
    scheduled_end_at = models.DateTimeField(null=True, blank=True, db_comment="작업 종료 일정(KST)")
    title = models.CharField(max_length=200)
    content = models.TextField()
    category = models.CharField(max_length=80)
    attachments = models.JSONField(default=list, blank=True)
    related_ids = models.JSONField(default=list, blank=True)
    related_request_ids = models.JSONField(default=list, blank=True)
    related_incident_ids = models.JSONField(default=list, blank=True)
    related_url = models.URLField(blank=True, max_length=2048)
    author = models.CharField(max_length=100)
    author_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_regional_notices",
    )

    def can_delete(self, user):
        return can_modify_owned_record(user, self.author_user_id) or (
            self.author_user_id is None and getattr(self, "legacy_author_match", False) and can_write(user)
        )

    class Meta:
        db_table = "ops_regional_notices"
        db_table_comment = "월별 권역 작업공지"
        ordering = ["scheduled_at", "region__region_name", "id"]
        constraints = [
            month_first_day_check("regional_notice_month_first_day"),
            models.CheckConstraint(
                condition=models.Q(scheduled_end_at__isnull=True) | models.Q(scheduled_end_at__gte=models.F("scheduled_at")),
                name="regional_notice_end_at_or_after_start",
            ),
            models.CheckConstraint(
                condition=(models.Q(region__isnull=False, country_code__isnull=True)
                           | models.Q(region__isnull=True, country_code__isnull=False, country_code__in=NOTICE_COUNTRIES)),
                name="regional_notice_valid_country",
            ),
        ]
