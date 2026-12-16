from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("regional_handovers", "0008_workprogressimage"),
    ]

    operations = [
        migrations.AlterField(
            model_name="regionalhandover",
            name="priority",
            field=models.CharField(
                choices=[("high", "리포트"), ("normal", "일반")],
                db_default="normal",
                default="normal",
                max_length=10,
            ),
        ),
    ]
