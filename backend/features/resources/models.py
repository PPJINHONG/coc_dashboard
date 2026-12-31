from django.db import models
from django.db.models.functions import Lower

from reporting.models import CurrentRow, month_first_day_check


DEFAULT_RESOURCE_SERVICES = ('HCLOUD', 'CCS')


class ResourceOption(models.Model):
    class Kind(models.TextChoices):
        SERVICE = 'service', '서비스'
        REGION_CODE = 'region_code', '리전 코드'

    kind = models.CharField(max_length=16, choices=Kind.choices)
    value = models.CharField(max_length=40)

    class Meta:
        db_table = 'infra_resource_options'
        ordering = ['kind', 'value']
        constraints = [
            models.UniqueConstraint(Lower('value'), 'kind', name='unique_resource_option_value'),
        ]


class InfrastructureResource(CurrentRow):
    service = models.CharField(max_length=40)
    host_count = models.PositiveIntegerField(default=0, db_default=0)
    vm_count = models.PositiveIntegerField(null=True, blank=True)
    compute_rack_count = models.PositiveIntegerField(null=True, blank=True)
    storage_count = models.PositiveIntegerField(null=True, blank=True)  # Storage Rack 수량
    remarks = models.TextField(blank=True, default='', db_default='')

    class Meta:
        db_table = 'infra_resources'
        db_table_comment = '월별 인프라 자원: 기준 월·리전·서비스별 Host·VM·Compute Rack·Storage Rack 수량'
        ordering = ['-period_month', 'region_id', 'service', 'id']
        constraints = [
            models.UniqueConstraint(fields=['period_month', 'region', 'service'], name='unique_monthly_resource_service'),
            month_first_day_check('resource_month_first_day'),
        ]


class ResourceMonthStart(models.Model):
    """모든 행을 삭제해도 같은 달을 다시 초기화하지 않도록 기록합니다."""

    period_month = models.DateField(primary_key=True)

    class Meta:
        db_table = 'infra_resource_month_starts'
