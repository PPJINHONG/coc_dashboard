import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from core.models import UserActivity
from core.roles import user_role
from core.security import must_change_password
from features.regional_handovers.models import RegionalHandover
from features.staff.models import StaffAssignment
from reporting.models import StaffMember

URL = "/api/members/"


def person(name, *, admin=False):
    return get_user_model().objects.create_user(
        username=name,
        first_name=name,
        email=f"{name.lower()}@example.com",
        password="1234",
        is_staff=admin,
    )


def client_for(user):
    client = APIClient(); client.force_login(user); return client


@pytest.mark.django_db
def test_members_lists_directory_and_only_different_accounts_are_read_only():
    member = person("Member")
    other = person("Other", admin=True)
    client = client_for(member)
    listed = client.get(URL)
    assert listed.status_code == 200
    accounts = {account["id"]: account for account in listed.data["accounts"]}
    assert accounts[member.pk]["can_edit"] and not accounts[other.pk]["can_edit"]
    assert not listed.data["assignable_roles"]
    assert set(accounts[other.pk]) == {"id", "name", "username", "email", "role", "is_active", "can_edit"}
    assert client.post(URL, {}, format="json").status_code == 403
    assert client.patch(f"{URL}{other.pk}/", {"name": "Changed"}, format="json").status_code == 403
    assert client.delete(f"{URL}{member.pk}/").status_code == 403
    assert client.post(f"{URL}{member.pk}/reset-password/", {}, format="json").status_code == 403
    assert APIClient().get(URL).status_code == 403


@pytest.mark.django_db
def test_member_updates_own_name_and_email_without_account_permissions():
    member = person("Member")
    client = client_for(member)
    url = f"{URL}{member.pk}/"
    for data in ({"role": "admin"}, {"is_active": False}, {"password": "new-password"}):
        assert client.patch(url, data, format="json").status_code == 403
    response = client.patch(url, {"name": "Updated Member", "email": "updated@example.com"}, format="json")
    assert response.status_code == 200, response.data
    assert response.data["can_edit"]
    member.refresh_from_db()
    assert member.username == member.first_name == "Updated Member"
    assert member.email == "updated@example.com"
    assert user_role(member) == "user" and member.is_active and member.check_password("1234")
    assert client.get(URL).status_code == 200
    assert UserActivity.objects.filter(user=member, action="update", target_type="account").exists()


@pytest.mark.django_db
@pytest.mark.parametrize("admin", [False, True])
def test_signed_in_member_changes_own_password_without_current_password(admin):
    member = person("Member", admin=admin)
    other = person("Other")
    client = client_for(member)
    other_session = client_for(member)
    data = {"password": "new-password", "confirm_password": "new-password"}
    url = "/api/auth/password/"
    assert APIClient().post(url, data, format="json").status_code == 403
    assert client.post(url, {**data, "confirm_password": "different"}, format="json").status_code == 400
    result = client.post(url, data, format="json")
    assert result.status_code == 200, result.data
    member.refresh_from_db()
    other.refresh_from_db()
    assert member.check_password("new-password") and other.check_password("1234")
    assert client.get("/api/me/").status_code == 200
    assert other_session.get("/api/me/").status_code == 403
    activity = UserActivity.objects.get(user=member, action="update", target_type="account")
    assert activity.after_data == {"must_change_password": False, "password_changed": True}


@pytest.mark.django_db
def test_admin_lists_assignable_roles_and_can_promote_user():
    admin = person("Admin", admin=True)
    target = person("Target")
    client = client_for(admin)
    result = client.get(URL)
    assert result.status_code == 200
    assert result.data["assignable_roles"] == [
        {"value": "user", "label": "사용자"},
        {"value": "admin", "label": "관리자"},
        {"value": "readonly", "label": "옵저버"},
    ]
    updated = client.patch(f"{URL}{target.pk}/", {"role": "admin"}, format="json")
    assert updated.status_code == 200 and updated.data["role"] == "admin"
    target.refresh_from_db(); assert target.is_staff and user_role(target) == "admin"
    assert client.patch(f"{URL}{target.pk}/", {"role": "team_lead"}, format="json").status_code == 400


@pytest.mark.django_db
def test_member_creation_uses_name_login_initial_password_and_default_role():
    admin = person("Admin", admin=True)
    client = client_for(admin)
    data = {"name": "신규 책임", "email": "new@example.com"}
    result = client.post(URL, data, format="json")
    assert result.status_code == 201, result.data
    target = get_user_model().objects.get(pk=result.data["id"])
    assert target.username == target.first_name == "신규 책임"
    assert target.email == "new@example.com" and target.check_password("1111")
    assert user_role(target) == "user" and must_change_password(target)
    assert client.post(URL, {"name": "신규 책임", "email": "other@example.com"}, format="json").status_code == 400
    assert "password" not in UserActivity.objects.get(action="create").after_data


@pytest.mark.django_db
def test_admin_updates_name_email_status_and_login_name_together():
    admin = person("Admin", admin=True)
    target = person("Before")
    result = client_for(admin).patch(
        f"{URL}{target.pk}/",
        {"name": "변경 이름", "email": "changed@example.com", "is_active": False},
        format="json",
    )
    assert result.status_code == 200, result.data
    target.refresh_from_db()
    assert target.username == target.first_name == "변경 이름"
    assert target.email == "changed@example.com" and not target.is_active


@pytest.mark.django_db
def test_password_reset_sets_1111_requires_change_and_invalidates_sessions():
    admin = person("Admin", admin=True)
    target = person("ResetTarget")
    target_client = client_for(target)
    assert target_client.get("/api/me/").status_code == 200
    response = client_for(admin).post(f"{URL}{target.pk}/reset-password/", {}, format="json")
    assert response.status_code == 200 and response.data["must_change_password"]
    target.refresh_from_db()
    assert target.check_password("1111") and must_change_password(target)
    assert target_client.get("/api/me/").status_code in (401, 403)
    activity = UserActivity.objects.filter(target_id=str(target.pk), summary__contains="비밀번호 초기화").get()
    assert "1111" not in str(activity.before_data) + str(activity.after_data)


@pytest.mark.django_db
def test_admin_can_change_own_email_without_changing_account_permissions():
    admin = person("Admin", admin=True)
    client = client_for(admin)
    own_url = f"{URL}{admin.pk}/"
    updated = client.patch(own_url, {"email": "updated@example.com"}, format="json")
    assert updated.status_code == 200, updated.data
    assert client.get("/api/me/").data["email"] == "updated@example.com"
    assert client.patch(own_url, {"email": "changed@example.com", "role": "user"}, format="json").status_code == 400
    admin.refresh_from_db()
    assert admin.is_staff and admin.email == "updated@example.com" and admin.check_password("1234")
    assert client.patch(f"{URL}{admin.pk}/", {"is_active": False}, format="json").status_code == 400
    assert client.post(f"{URL}{admin.pk}/reset-password/", {}, format="json").status_code == 400
    superuser = get_user_model().objects.create_superuser(username="Root", first_name="Root", email="root@example.com", password="1234")
    assert client.patch(f"{URL}{superuser.pk}/", {"role": "user"}, format="json").status_code == 400


@pytest.mark.django_db
def test_report_reader_can_only_use_report_and_account_endpoints():
    admin = client_for(person("ReportAdmin", admin=True))
    created = admin.post(URL, {"name": "Reader", "email": "reader@example.com", "role": "readonly"}, format="json")
    assert created.status_code == 201, created.data
    reader = get_user_model().objects.get(pk=created.data["id"])
    assert user_role(reader) == "readonly" and not reader.is_staff
    session = client_for(reader)
    assert session.get("/api/operations/current/").status_code == 403
    assert session.post(
        "/api/auth/password/", {"password": "report-reader-password", "confirm_password": "report-reader-password"},
        format="json",
    ).status_code == 200
    assert session.get("/api/me/").data["role"] == "readonly"

    StaffAssignment.objects.create(
        staff=StaffMember.objects.create(staff_name="Report Staffing"),
        country_code="KR", deployment_date="2026-12-01", custom_values={"internal": "private"},
    )
    visible = RegionalHandover.objects.create(
        region="KR", priority="high", handover_date="2026-12-01", title="Report incident",
        report_headline="Report summary", content_html="<p>Private details</p>", author_name="Author",
    )
    RegionalHandover.objects.create(
        region="KR", handover_date="2026-12-01", title="Ordinary incident",
        content_html="<p>Internal only</p>", author_name="Author",
    )
    bootstrap = session.get("/api/operations/bootstrap/")
    assert bootstrap.status_code == 200
    assert bootstrap.data["staff_members"] == []
    snapshot = session.get("/api/operations/current/?month=2026-12")
    assert snapshot.status_code == 200
    assert set(snapshot.data) == {"revision", "updated_at", "month", "totals", "logs", "resources", "staff", "work_results"}
    assert snapshot.data["logs"] == []
    assert snapshot.data["staff"] == [{
        "country_code": "KR", "staff_name": "Report Staffing", "deployment_date": "2026-12-01",
        "assignment_end_date": None, "resignation_date": None,
    }]
    report_handovers = session.get("/api/operations/regional_handovers/?month=2026-12")
    assert report_handovers.status_code == 200
    assert report_handovers.data["rows"] == [{
        "id": visible.id, "region": "KR", "priority": "high", "title": "Report incident",
        "report_headline": "Report summary",
    }]

    for path in (
        "/api/operations/staff/trend/",
        "/api/operations/regional_requests/",
        "/api/operations/regional_handovers/1/",
        "/api/navigation/preferences/",
        "/api/members/",
    ):
        assert session.get(path).status_code == 403
    assert session.post("/api/operations/regional_handovers/", {}, format="json").status_code == 403

    assert admin.patch(f"{URL}{reader.pk}/", {"role": "user"}, format="json").status_code == 200
    assert session.get("/api/me/").data["role"] == "user"
    assert session.get("/api/navigation/preferences/").status_code == 200


@pytest.mark.django_db
def test_only_admin_can_delete_other_member_after_name_confirmation():
    admin = person("DeleteAdmin", admin=True)
    member = person("DeleteMember")
    admin_client = client_for(admin)
    member_client = client_for(member)
    url = f"{URL}{member.pk}/"
    data = {"confirm_name": member.username}

    assert member_client.delete(url, data, format="json").status_code == 403
    assert admin_client.delete(url, {"confirm_name": "Wrong"}, format="json").status_code == 400
    assert admin_client.delete(f"{URL}{admin.pk}/", {"confirm_name": admin.username}, format="json").status_code == 400
    root = get_user_model().objects.create_superuser(username="DeleteRoot", password="1234", email="delete-root@example.com")
    assert admin_client.delete(f"{URL}{root.pk}/", {"confirm_name": root.username}, format="json").status_code == 400

    assert admin_client.delete(url, data, format="json").status_code == 204
    assert not get_user_model().objects.filter(pk=member.pk).exists()
    assert member_client.get("/api/me/").status_code == 403
    assert UserActivity.objects.filter(action="delete", target_type="account", target_id=str(member.pk)).exists()
