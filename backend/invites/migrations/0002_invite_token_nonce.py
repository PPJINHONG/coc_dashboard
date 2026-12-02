from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("invites", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="invite",
            name="token_nonce",
            field=models.CharField(blank=True, editable=False, max_length=32, null=True),
        ),
    ]
