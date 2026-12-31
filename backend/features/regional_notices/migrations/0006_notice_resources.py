from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("regional_notices", "0005_regionalnotice_common_country")]
    operations = [
        migrations.AddField(model_name="regionalnotice", name="attachments", field=models.JSONField(default=list, blank=True)),
        migrations.AddField(model_name="regionalnotice", name="related_ids", field=models.JSONField(default=list, blank=True)),
        migrations.AddField(model_name="regionalnotice", name="related_url", field=models.URLField(blank=True, max_length=2048)),
    ]
