from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('work_results', '0003_workresult_human_error_count_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='workresult',
            name='human_error_notes',
            field=models.TextField(blank=True, default='', verbose_name='휴먼에러 비고'),
        ),
    ]
