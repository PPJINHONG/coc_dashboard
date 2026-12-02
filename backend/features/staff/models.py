from django.conf import settings
from django.db import models
from django.db.models import Q
import uuid

from reporting.models import StaffMember


class StaffAssignment(models.Model):
    account = models.OneToOneField(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                  related_name='staff_profile', db_comment='직접 연결한 회원 계정')
    hire_date = models.DateField(null=True, blank=True, db_comment='입사일')
    assignment_end_date = models.DateField(null=True, blank=True, db_comment='업무 종료일')
    deployment_date = models.DateField(null=True, blank=True, db_comment='운영 업무 투입일')
    resignation_date = models.DateField(null=True, blank=True, db_comment='회사 퇴사일 (마지막 재직일)')
    custom_values = models.JSONField(default=dict, blank=True, db_default={})
    country_code = models.CharField(max_length=2, choices=[('KR', 'KR'), ('EU', 'EU'), ('NA', 'NA')])
    updated_at = models.DateTimeField(auto_now=True, db_default=models.functions.Now())
    staff = models.ForeignKey(StaffMember, db_column='staff_member_id', on_delete=models.PROTECT)
    # 직책은 모르는 경우 기본값인 책임으로 저장합니다.
    job_title = models.CharField(max_length=100, default='책임', db_default='책임')

    class Meta:
        db_table = 'ops_staff_assignments'
        db_table_comment = '현재 운영 인력 배치'
        ordering = ['country_code', 'staff__staff_name', 'id']
        constraints = [
            models.UniqueConstraint(fields=['staff'], name='unique_current_staff_assignment'),
            models.CheckConstraint(condition=Q(country_code__in=['KR', 'EU', 'NA']), name='current_staff_valid_country'),
            models.CheckConstraint(condition=Q(deployment_date__isnull=True) | Q(resignation_date__isnull=True) | Q(resignation_date__gte=models.F('deployment_date')), name='staff_valid_employment_dates'),
        ]


class StaffResponsibility(models.Model):
    country_code = models.CharField(max_length=2, primary_key=True, choices=[('KR', 'KR'), ('EU', 'EU'), ('NA', 'NA')])
    site_representative = models.ForeignKey(StaffAssignment, null=True, blank=True, on_delete=models.SET_NULL, related_name='represented_countries')
    team_lead = models.ForeignKey(StaffAssignment, null=True, blank=True, on_delete=models.SET_NULL, related_name='led_teams')
    group_lead = models.ForeignKey(StaffAssignment, null=True, blank=True, on_delete=models.SET_NULL, related_name='led_groups')
    # 한국 시간(KST) 기준 근무 시간. 다음 권역의 출근 시간이 이 권역의 퇴근 시간입니다. 비어 있으면 09:00~18:00입니다.
    work_start = models.TimeField(null=True, blank=True, db_comment='출근 시간 (KST)')
    work_end = models.TimeField(null=True, blank=True, db_comment='퇴근 시간 (KST)')
    updated_at = models.DateTimeField(auto_now=True, db_default=models.functions.Now())

    class Meta:
        db_table = 'ops_staff_responsibilities'
        ordering = ['country_code']
        constraints = [models.CheckConstraint(condition=Q(country_code__in=['KR', 'EU', 'NA']), name='staff_responsibility_valid_country')]


def staff_column_key():
    return 'custom_' + uuid.uuid4().hex


class StaffColumn(models.Model):
    key = models.CharField(max_length=40, unique=True, default=staff_column_key, editable=False)
    label = models.CharField(max_length=80, unique=True)
    allow_free_text = models.BooleanField(default=False, db_default=False)
    position = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        db_table = 'ops_staff_columns'
        ordering = ['position', 'id']


class StaffChoice(models.Model):
    kind = models.CharField(max_length=40)
    column = models.ForeignKey(StaffColumn, on_delete=models.PROTECT)
    value = models.CharField(max_length=150)

    class Meta:
        db_table = 'ops_staff_choices'
        ordering = ['kind', 'value', 'id']
        constraints = [
            models.UniqueConstraint(fields=['kind', 'value'], name='unique_staff_shared_choice'),
            models.CheckConstraint(condition=Q(kind__startswith='custom_'), name='staff_choice_valid_kind_v3'),
        ]

    def get_kind_display(self):
        return self.column.label


class StaffHeadcountRecord(models.Model):
    """기존 월별 권역 인원 기록."""

    period_month = models.DateField(db_comment='기준 월 (그 달 1일)')
    country_code = models.CharField(max_length=2, choices=[('KR', 'KR'), ('EU', 'EU'), ('NA', 'NA')])
    headcount = models.PositiveIntegerField(db_comment='그 달 말 운영 인원')
    entries = models.PositiveIntegerField(default=0, db_default=0, db_comment='그 달 투입 인원')
    exits = models.PositiveIntegerField(default=0, db_default=0, db_comment='그 달 퇴사 인원')

    class Meta:
        db_table = 'ops_staff_headcount_records'
        db_table_comment = '월별 권역 운영 인원 기록'
        ordering = ['period_month', 'country_code']
        constraints = [
            models.UniqueConstraint(fields=['period_month', 'country_code'], name='unique_staff_headcount_month_country'),
            models.CheckConstraint(condition=Q(country_code__in=['KR', 'EU', 'NA']), name='staff_headcount_valid_country'),
        ]


class StaffTableLayout(models.Model):
    """기본 열 두 개의 위치. 추가 열 순서는 StaffColumn.position을 사용한다."""

    name_position = models.PositiveIntegerField(default=0)
    region_position = models.PositiveIntegerField(default=1)
    date_positions = models.JSONField(default=dict, blank=True, db_default={})
