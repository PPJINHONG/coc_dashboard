from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("regional_notices", "0003_regionalnotice_author_user"),
    ]

    operations = [
        migrations.AddField(
            model_name="regionalnotice",
            name="scheduled_end_at",
            field=models.DateTimeField(blank=True, db_comment="작업 종료 일정(KST)", null=True),
        ),
        migrations.AddConstraint(
            model_name="regionalnotice",
            constraint=models.CheckConstraint(
                condition=models.Q(scheduled_end_at__isnull=True) | models.Q(scheduled_end_at__gte=models.F("scheduled_at")),
                name="regional_notice_end_at_or_after_start",
            ),
        ),
    ]
