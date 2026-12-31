from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("regional_notices", "0006_notice_resources")]
    operations = [
        migrations.AddField(model_name="regionalnotice", name="related_request_ids", field=models.JSONField(default=list, blank=True)),
        migrations.AddField(model_name="regionalnotice", name="related_incident_ids", field=models.JSONField(default=list, blank=True)),
    ]
