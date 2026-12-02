from django.db import migrations, models
import django.db.models.deletion
import django.db.models.functions.datetime


class Migration(migrations.Migration):
    dependencies = [
        ("regional_requests", "0003_remove_regionalrequest_regional_request_valid_timezone_and_more"),
    ]

    operations = [
        migrations.CreateModel(
            name="RegionalRequestComment",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("author_name", models.CharField(max_length=150)),
                ("content", models.CharField(max_length=2000)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_default=django.db.models.functions.datetime.Now())),
                ("request", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="comments", to="regional_requests.regionalrequest")),
            ],
            options={
                "db_table": "ops_regional_request_comments",
                "db_table_comment": "권역 요청작업 코멘트",
                "ordering": ["created_at", "id"],
            },
        ),
    ]
