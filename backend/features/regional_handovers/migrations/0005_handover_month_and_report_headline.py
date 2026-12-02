from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("regional_handovers", "0004_remove_regionalhandover_regional_handover_valid_status_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="regionalhandover",
            name="period_month",
            field=models.DateField(blank=True, db_comment="리포트 기준 월(그 달 1일)", db_index=True, null=True),
        ),
        migrations.AddField(
            model_name="regionalhandover",
            name="report_headline",
            field=models.CharField(blank=True, db_default="", default="", max_length=200),
        ),
        migrations.AddConstraint(
            model_name="regionalhandover",
            constraint=models.CheckConstraint(
                condition=models.Q(period_month__day=1),
                name="regional_handover_month_first_day",
            ),
        ),
    ]
