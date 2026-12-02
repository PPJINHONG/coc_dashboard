from django.db import migrations


OBSOLETE_KEYS = {
    "job_description",
    "pc_ip",
    "autoever_account",
    "z_account",
    "grade",
}


def scrub(value, removed_keys):
    if isinstance(value, dict):
        return {
            key: scrub(item, removed_keys)
            for key, item in value.items()
            if key not in removed_keys
        }
    if isinstance(value, list):
        return [scrub(item, removed_keys) for item in value]
    return value


def remove_obsolete_data(apps, schema_editor):
    alias = schema_editor.connection.alias
    Assignment = apps.get_model("staff", "StaffAssignment")
    Choice = apps.get_model("staff", "StaffChoice")
    Column = apps.get_model("staff", "StaffColumn")
    ChangeLog = apps.get_model("reporting", "ChangeLog")
    DataState = apps.get_model("reporting", "DataState")
    UserActivity = apps.get_model("core", "UserActivity")

    grade_columns = list(Column.objects.using(alias).filter(label="등급"))
    grade_keys = {column.key for column in grade_columns}
    removed_keys = OBSOLETE_KEYS | grade_keys

    if grade_keys:
        rows = []
        for row in Assignment.objects.using(alias).all():
            values = dict(row.custom_values or {})
            cleaned = {key: value for key, value in values.items() if key not in grade_keys}
            if cleaned != values:
                row.custom_values = cleaned
                rows.append(row)
        if rows:
            Assignment.objects.using(alias).bulk_update(rows, ["custom_values"])
        Choice.objects.using(alias).filter(column_id__in=[column.pk for column in grade_columns]).delete()
        Column.objects.using(alias).filter(pk__in=[column.pk for column in grade_columns]).delete()

    for position, column in enumerate(Column.objects.using(alias).order_by("position", "id"), 1):
        if column.position != position:
            column.position = position
            column.save(update_fields=["position"], using=alias)

    for log in ChangeLog.objects.using(alias).filter(section="staff"):
        log.before_data = scrub(log.before_data, removed_keys)
        log.after_data = scrub(log.after_data, removed_keys)
        log.restore_data = {}
        log.save(update_fields=["before_data", "after_data", "restore_data"], using=alias)

    for activity in UserActivity.objects.using(alias).filter(target_type="staff"):
        activity.before_data = scrub(activity.before_data, removed_keys)
        activity.after_data = scrub(activity.after_data, removed_keys)
        activity.changes = scrub(activity.changes, removed_keys)
        activity.save(update_fields=["before_data", "after_data", "changes"], using=alias)

    state = DataState.objects.using(alias).filter(pk=1).first()
    if state:
        state.revision += 1
        state.save(update_fields=["revision"], using=alias)


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0005_accountsecurity"),
        ("staff", "0015_remove_staff_calendar"),
    ]

    operations = [
        migrations.RunPython(remove_obsolete_data, migrations.RunPython.noop),
        migrations.RemoveField(model_name="staffassignment", name="autoever_account"),
        migrations.RemoveField(model_name="staffassignment", name="job_description"),
        migrations.RemoveField(model_name="staffassignment", name="pc_ip"),
        migrations.RemoveField(model_name="staffassignment", name="z_account"),
    ]
