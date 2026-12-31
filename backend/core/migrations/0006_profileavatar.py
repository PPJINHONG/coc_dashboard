from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0005_accountsecurity")]
    operations = [
        migrations.CreateModel(
            name="ProfileAvatar",
            fields=[
                ("user", models.OneToOneField(on_delete=models.CASCADE, primary_key=True, related_name="avatar",
                                              serialize=False, to=settings.AUTH_USER_MODEL)),
                ("preset", models.CharField(blank=True, max_length=2)),
                ("photo", models.BinaryField(default=bytes)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
        ),
    ]
