from django.db import migrations, models
from django.db.models.functions import Lower


class Migration(migrations.Migration):
    dependencies = [('resources', '0005_alter_infrastructureresource_table_comment_and_more')]

    operations = [
        migrations.CreateModel(
            name='ResourceOption',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('kind', models.CharField(choices=[('service', '서비스'), ('region_code', '리전 코드')], max_length=16)),
                ('value', models.CharField(max_length=40)),
            ],
            options={
                'db_table': 'infra_resource_options',
                'ordering': ['kind', 'value'],
                'constraints': [models.UniqueConstraint(Lower('value'), 'kind', name='unique_resource_option_value')],
            },
        ),
        migrations.RemoveConstraint(model_name='infrastructureresource', name='resource_valid_service'),
        migrations.AlterField(model_name='infrastructureresource', name='service', field=models.CharField(max_length=40)),
        migrations.AlterModelTableComment(
            name='infrastructureresource',
            table_comment='월별 인프라 자원: 기준 월·리전·서비스별 Host·VM·Compute Rack·Storage Rack 수량',
        ),
    ]
