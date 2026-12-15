from django.db import migrations, models
from django.db.models.functions import Now


class Migration(migrations.Migration):
    dependencies = [('work_results', '0004_workresult_human_error_notes')]

    operations = [
        migrations.AddField(
            model_name='workresult',
            name='updated_at',
            field=models.DateTimeField(auto_now=True, db_default=Now()),
        ),
    ]
