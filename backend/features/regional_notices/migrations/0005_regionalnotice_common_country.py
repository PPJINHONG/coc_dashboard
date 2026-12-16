from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("regional_notices", "0004_regionalnotice_scheduled_end_at"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="regionalnotice",
            name="regional_notice_valid_country",
        ),
        migrations.AlterField(
            model_name="regionalnotice",
            name="country_code",
            field=models.CharField(blank=True, max_length=6, null=True),
        ),
        migrations.AddConstraint(
            model_name="regionalnotice",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(region__isnull=False, country_code__isnull=True)
                    | models.Q(
                        region__isnull=True,
                        country_code__isnull=False,
                        country_code__in=("COMMON", "KR", "NA", "EU"),
                    )
                ),
                name="regional_notice_valid_country",
            ),
        ),
    ]
