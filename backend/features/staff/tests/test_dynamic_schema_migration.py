import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

MIGRATE_FROM = [("staff", "0009_staff_headcount_records"), ("reporting", "0021_delete_service")]
MIGRATE_TO = [("staff", "0016_remove_obsolete_staff_fields"), ("reporting", "0021_delete_service"), ("core", "0005_accountsecurity")]


@pytest.mark.django_db(transaction=True)
def test_dynamic_staff_migration_removes_fixed_items_and_clears_old_catalog():
    executor = MigrationExecutor(connection)
    executor.migrate(MIGRATE_FROM)
    old = executor.loader.project_state(MIGRATE_FROM).apps
    Member = old.get_model("reporting", "StaffMember")
    Assignment = old.get_model("staff", "StaffAssignment")
    Column = old.get_model("staff", "StaffColumn")
    Choice = old.get_model("staff", "StaffChoice")
    ChangeLog = old.get_model("reporting", "ChangeLog")
    member = Member.objects.create(staff_name="기존 인력")
    column = Column.objects.create(label="기존 추가 열")
    Assignment.objects.create(
        staff_id=member.pk,
        country_code="KR",
        job_title="팀원",
        company_name="기존 회사",
        work_location="상암",
        grade="L2",
        job_description="기존 업무",
        pc_ip="10.0.0.1",
        autoever_account="old-account",
        z_account="old-z",
        custom_values={column.key: "기존 값"},
    )
    Choice.objects.create(kind="company_name", country_code="", value="기존 회사")
    Choice.objects.create(kind=column.key, column_id=column.pk, country_code="", value="기존 값")
    log = ChangeLog.objects.create(section="staff", action="update", actor_name="테스트", summary="이전 항목", restore_data={"changes": [{}]})

    executor = MigrationExecutor(connection)
    executor.migrate(MIGRATE_TO)
    new = executor.loader.project_state(MIGRATE_TO).apps
    Assignment = new.get_model("staff", "StaffAssignment")
    Column = new.get_model("staff", "StaffColumn")
    Choice = new.get_model("staff", "StaffChoice")
    ChangeLog = new.get_model("reporting", "ChangeLog")
    row = Assignment.objects.get()
    assert row.job_title == "책임" and row.custom_values == {}
    assert not Column.objects.exists() and not Choice.objects.exists()
    assert ChangeLog.objects.get(pk=log.pk).restore_data == {}
    with connection.cursor() as cursor:
        assert "ops_staff_calendar_events" not in connection.introspection.table_names(cursor)
        names = {field.name for field in connection.introspection.get_table_description(cursor, "ops_staff_assignments")}
    assert not {"company_name", "work_location", "grade", "job_description", "pc_ip", "autoever_account", "z_account"} & names


@pytest.mark.django_db(transaction=True)
def test_obsolete_profile_fields_and_dynamic_grade_are_deleted():
    before_target = [("staff", "0015_remove_staff_calendar"), ("reporting", "0021_delete_service"), ("core", "0005_accountsecurity")]
    executor = MigrationExecutor(connection)
    executor.migrate(before_target)
    old = executor.loader.project_state(before_target).apps
    Member = old.get_model("reporting", "StaffMember")
    Assignment = old.get_model("staff", "StaffAssignment")
    Column = old.get_model("staff", "StaffColumn")
    Choice = old.get_model("staff", "StaffChoice")
    ChangeLog = old.get_model("reporting", "ChangeLog")
    DataState = old.get_model("reporting", "DataState")
    UserActivity = old.get_model("core", "UserActivity")

    location = Column.objects.create(label="근무지", allow_free_text=True, position=1)
    grade = Column.objects.create(label="등급", allow_free_text=True, position=2)
    Choice.objects.create(column_id=grade.pk, kind=grade.key, value="L5")
    member = Member.objects.create(staff_name="삭제 확인 인력")
    row = Assignment.objects.create(
        staff_id=member.pk,
        country_code="KR",
        job_description="삭제할 업무",
        pc_ip="10.0.0.1",
        autoever_account="delete-account",
        z_account="delete-z",
        custom_values={location.key: "상암", grade.key: "L5"},
    )
    log = ChangeLog.objects.create(
        section="staff",
        action="update",
        actor_name="테스트",
        summary="삭제 필드 확인",
        after_data={"job_description": "삭제할 업무", "custom_values": {grade.key: "L5"}},
        restore_data={"changes": [{"after": {"pc_ip": "10.0.0.1", "custom_values": {grade.key: "L5"}}}]},
    )
    activity = UserActivity.objects.create(
        username="테스트",
        action="update",
        target_type="staff",
        target_id=str(row.pk),
        summary="삭제 필드 확인",
        after_data={"z_account": "delete-z", "custom_values": {grade.key: "L5"}},
        changes={"autoever_account": {"before": "", "after": "delete-account"}},
    )
    DataState.objects.update_or_create(pk=1, defaults={"revision": 10})

    executor = MigrationExecutor(connection)
    executor.migrate(MIGRATE_TO)
    new = executor.loader.project_state(MIGRATE_TO).apps
    Assignment = new.get_model("staff", "StaffAssignment")
    Column = new.get_model("staff", "StaffColumn")
    Choice = new.get_model("staff", "StaffChoice")
    ChangeLog = new.get_model("reporting", "ChangeLog")
    DataState = new.get_model("reporting", "DataState")
    UserActivity = new.get_model("core", "UserActivity")

    assert Assignment.objects.get(pk=row.pk).custom_values == {location.key: "상암"}
    assert list(Column.objects.values_list("label", "position")) == [("근무지", 1)]
    assert not Choice.objects.exists()
    saved_log = ChangeLog.objects.get(pk=log.pk)
    assert saved_log.after_data == {"custom_values": {}} and saved_log.restore_data == {}
    saved_activity = UserActivity.objects.get(pk=activity.pk)
    assert saved_activity.after_data == {"custom_values": {}} and saved_activity.changes == {}
    assert DataState.objects.get(pk=1).revision == 11
