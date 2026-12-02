from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("regional_handovers", "0005_handover_month_and_report_headline"),
    ]

    operations = [
        migrations.AddField(
            model_name="regionalhandover",
            name="handover_date",
            field=models.DateField(blank=True, db_comment="사용자가 지정한 핸드오버 생성일", db_index=True, null=True),
        ),
    ]
