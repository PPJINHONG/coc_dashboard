from django.db import models


class WorkResult(models.Model):
    period_month = models.DateField('기준 월')
    country_code = models.CharField('리전', max_length=2, choices=[(code, code) for code in ('KR', 'NA', 'EU')])
    category = models.CharField('처리 구분', max_length=10, choices=[('ticket', '티켓 처리 결과'), ('change', '변경요청 처리 결과'), ('incident', '장애 발생 건수')])
    total = models.PositiveIntegerField('전체 건수')
    completed = models.PositiveIntegerField('완료 건수')
    human_error_count = models.PositiveIntegerField('휴먼에러 건수', null=True, blank=True)
    human_error_notes = models.TextField('휴먼에러 비고', blank=True, default='')
    notes = models.TextField('비고', blank=True)
    updated_at = models.DateTimeField(auto_now=True, db_default=models.functions.Now())

    class Meta:
        db_table = 'ops_work_results'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(human_error_count__isnull=True) |
                          models.Q(category='incident', human_error_count__lte=models.F('total')),
                name='work_result_valid_human_error_count',
            ),
            models.UniqueConstraint(fields=('period_month', 'country_code', 'category'), name='unique_monthly_work_result'),
            models.CheckConstraint(condition=models.Q(completed__lte=models.F('total')), name='work_result_completed_within_total'),
        ]
