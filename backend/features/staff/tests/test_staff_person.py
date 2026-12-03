import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from core.models import UserActivity
from core.roles import ROLE_READONLY, apply_role
from features.staff.models import StaffAssignment, StaffColumn, StaffResponsibility
from reporting.models import ChangeLog, DataState, StaffMember

URL = "/api/operations/staff/"


def client(admin=False, name="Member"):
    user = get_user_model().objects.create_user(username=name, first_name=name, email=f"{name.lower()}@example.com", is_staff=admin)
    api = APIClient(); api.force_authenticate(user); return api, user


def person(name, country="KR", account=None):
    return StaffAssignment.objects.create(staff=StaffMember.objects.create(staff_name=name), country_code=country, account=account)


def revision():
    return DataState.objects.get_or_create(pk=1)[0].revision


@pytest.mark.django_db
def test_admin_creates_and_updates_one_person_without_touching_others():
    kept = person("기존 인력")
    admin, _ = client(True, "Admin")
    created = admin.post(URL, {"revision": revision(), "person": {"hire_date": "2025-01-01", "deployment_date": "2025-02-01", "staff_name": "신규 인력", "country_code": "EU"}}, format="json")
    assert created.status_code == 201, created.data
    updated = admin.patch(URL, {"revision": created.data["revision"], "person": {"id": created.data["person"]["id"], "staff_name": "수정 인력", "country_code": "NA"}}, format="json")
    assert updated.status_code == 200, updated.data
    kept.refresh_from_db(); assert kept.staff.staff_name == "기존 인력"
    assert StaffAssignment.objects.count() == 2 and ChangeLog.objects.filter(section="staff").count() == 2


@pytest.mark.django_db
def test_user_can_add_and_edit_people_but_cannot_delete_them():
    api, user = client(False, "사용자")
    own = person("사용자", account=user)
    other = person("다른 인력", country="EU")
    column = StaffColumn.objects.create(label="근무지", allow_free_text=True)
    new_person = {
        "hire_date": "2025-01-01", "deployment_date": "2025-02-01",
        "staff_name": "신규", "country_code": "KR", "custom_values": {column.key: "재택"},
    }
    _, unlinked_account = client(False, "연결 가능 사용자")
    for restricted in ({"job_title": "관리자"}, {"account": unlinked_account.pk}):
        denied = api.post(URL, {"revision": revision(), "person": {**new_person, **restricted}}, format="json")
        assert denied.status_code == 403, denied.data
    created = api.post(URL, {"revision": revision(), "person": new_person}, format="json")
    assert created.status_code == 201, created.data
    registered = StaffAssignment.objects.get(pk=created.data["person"]["id"])
    assert registered.account_id is None and registered.job_title == "책임"
    assert registered.custom_values == {column.key: "재택"}
    assert UserActivity.objects.filter(user=user, action="create", target_type="staff", target_id=str(registered.pk)).exists()
    response = api.patch(URL, {"revision": revision(), "person": {
        "id": other.pk, "staff_name": "다른 인력 변경", "country_code": "NA",
        "deployment_date": "2025-02-01", "custom_values": {column.key: "재택"},
    }}, format="json")
    assert response.status_code == 200, response.data
    other.refresh_from_db()
    assert other.staff.staff_name == "다른 인력 변경"
    assert other.country_code == "NA"
    assert other.deployment_date.isoformat() == "2025-02-01"
    assert other.custom_values == {column.key: "재택"}
    assert UserActivity.objects.filter(user=user, action="update", target_type="staff", target_id=str(other.pk)).exists()
    response = api.patch(URL, {"revision": revision(), "person": {"id": own.pk, "staff_name": "본인 변경"}}, format="json")
    assert response.status_code == 200, response.data
    assert api.delete(f"{URL}{other.pk}/", {"revision": revision()}, format="json").status_code == 403
    assert StaffAssignment.objects.filter(pk=other.pk).exists()


@pytest.mark.django_db
def test_user_cannot_change_display_title_or_link_an_account():
    api, user = client()
    other = person("다른 인력")
    for changes in ({"job_title": "관리자"}, {"account": user.pk}):
        response = api.patch(URL, {"revision": revision(), "person": {"id": other.pk, **changes}}, format="json")
        assert response.status_code == 403, response.data
    other.refresh_from_db()
    assert other.account_id is None and other.job_title == "책임"


@pytest.mark.django_db
def test_user_can_edit_linked_staff_without_renaming_another_account():
    api, _ = client(False, "사용자")
    _, account = client(True, "연결된 관리자")
    other = person(account.first_name, account=account)
    response = api.patch(URL, {"revision": revision(), "person": {
        "id": other.pk, "staff_name": "다른 로그인 이름",
    }}, format="json")
    assert response.status_code == 403, response.data
    response = api.patch(URL, {"revision": revision(), "person": {
        "id": other.pk, "staff_name": account.first_name, "country_code": "EU",
    }}, format="json")
    assert response.status_code == 200, response.data
    account.refresh_from_db()
    assert account.username == "연결된 관리자"


@pytest.mark.django_db
def test_observer_cannot_register_or_modify_staff():
    api, user = client(False, "옵저버")
    apply_role(user, ROLE_READONLY)
    own = person("옵저버", account=user)
    denied = api.post(URL, {"revision": revision(), "person": {
        "hire_date": "2025-01-01", "deployment_date": "2025-02-01",
        "staff_name": "등록 시도", "country_code": "KR",
    }}, format="json")
    assert denied.status_code == 403, denied.data
    response = api.patch(URL, {"revision": revision(), "person": {"id": own.pk, "staff_name": "변경"}}, format="json")
    assert response.status_code == 403, response.data


@pytest.mark.django_db
def test_country_is_required_and_post_patch_cannot_be_confused():
    admin, _ = client(True, "Admin")
    existing = person("기존")
    assert admin.post(URL, {"revision": revision(), "person": {"id": existing.pk, "staff_name": "오류", "country_code": "KR"}}, format="json").status_code == 400
    assert admin.patch(URL, {"revision": revision(), "person": {"hire_date": "2025-01-01", "deployment_date": "2025-02-01", "staff_name": "오류", "country_code": "KR"}}, format="json").status_code == 400
    assert admin.post(URL, {"revision": revision(), "person": {"hire_date": "2025-01-01", "deployment_date": "2025-02-01", "staff_name": "권역 없음"}}, format="json").status_code == 400


@pytest.mark.django_db
def test_admin_deletes_only_selected_assignment_and_records_history():
    admin, user = client(True, "Admin")
    target = person("삭제 대상", account=user)
    other = person("유지 대상")
    responsibility = StaffResponsibility.objects.create(country_code="KR", team_lead=target, group_lead=other)
    url = f"{URL}{target.pk}/"
    original_revision = revision()

    stale = admin.delete(url, {"revision": original_revision - 1}, format="json")
    assert stale.status_code == 409
    assert StaffAssignment.objects.filter(pk=target.pk).exists()
    assert not ChangeLog.objects.filter(section="staff", action="delete").exists()

    response = admin.delete(url, {"revision": original_revision}, format="json")
    assert response.status_code == 200, response.data
    assert response.data["revision"] == original_revision + 1
    assert list(StaffAssignment.objects.values_list("pk", flat=True)) == [other.pk]
    assert not StaffMember.objects.filter(pk=target.staff_id).exists()
    assert get_user_model().objects.filter(pk=user.pk, is_active=True).exists()
    responsibility.refresh_from_db()
    assert responsibility.team_lead_id is None
    assert responsibility.group_lead_id == other.pk
    log = ChangeLog.objects.get(section="staff", action="delete")
    assert log.before_data["id"] == target.pk
    assert any(change["model"] == "staff.staffassignment" and change["after"] is None for change in log.restore_data["changes"])
    assert UserActivity.objects.filter(action="delete", target_type="staff", target_id=str(target.pk)).exists()
    assert admin.delete(url, {"revision": response.data["revision"]}, format="json").status_code == 404
    assert revision() == response.data["revision"]
