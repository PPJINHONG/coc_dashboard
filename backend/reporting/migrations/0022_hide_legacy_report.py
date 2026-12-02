from django.db import migrations, models

from reporting.models import default_hidden_tabs


def hide_legacy_report(apps, schema_editor):
    preference = apps.get_model('reporting', 'NavigationPreference')
    rows = preference.objects.using(schema_editor.connection.alias).exclude(hidden_tabs__contains=['report'])
    rows.update(hidden_tabs=models.Func(
        models.F('hidden_tabs'), models.Value(['report'], output_field=models.JSONField()),
        template='(%(expressions)s)', arg_joiner=' || ',
    ))


class Migration(migrations.Migration):
    dependencies = [('reporting', '0021_delete_service')]

    operations = [
        migrations.AlterField(
            model_name='navigationpreference',
            name='hidden_tabs',
            field=models.JSONField(default=default_hidden_tabs, db_default=['report']),
        ),
        migrations.RunPython(hide_legacy_report, migrations.RunPython.noop),
    ]
