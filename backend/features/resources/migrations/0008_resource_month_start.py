from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('resources', '0007_initialize_resource_options')]

    operations = [
        migrations.CreateModel(
            name='ResourceMonthStart',
            fields=[('period_month', models.DateField(primary_key=True, serialize=False))],
            options={'db_table': 'infra_resource_month_starts'},
        ),
    ]
