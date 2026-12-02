from django.db import migrations


def initialize_options(apps, schema_editor):
    db = schema_editor.connection.alias
    option = apps.get_model('resources', 'ResourceOption')
    option.objects.using(db).bulk_create(
        [option(kind='service', value=value) for value in ('HCLOUD', 'CCS')],
        ignore_conflicts=True,
    )


class Migration(migrations.Migration):
    dependencies = [('resources', '0006_resource_options')]
    operations = [migrations.RunPython(initialize_options, migrations.RunPython.noop)]
