from datetime import date, datetime, timezone

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from features.staff.models import StaffAssignment, StaffColumn, StaffChoice, StaffHeadcountRecord, StaffResponsibility
from reporting.models import DataState, StaffMember

ROOT = "/api/operations/staff/"


def account(name, admin=False):
    return get_user_model().objects.create_user(username=name, first_name=name, email=f"{name.lower()}@example.com", is_staff=admin)


def client(user):
    api = APIClient(); api.force_authenticate(user); return api


def person(name, country="KR", user=None, **values):
    return StaffAssignment.objects.create(staff=StaffMember.objects.create(staff_name=name), country_code=country, account=user, **values)


def revision():
    return DataState.objects.get_or_create(pk=1)[0].revision


@pytest.mark.django_db
def test_admin_options_include_accounts_and_user_options_do_not():
    admin = account("Admin", True); member = account("Member")
    person("Member", user=member)
    assert len(client(admin).get(ROOT + "options/").data["accounts"]) == 2
    options = client(member).get(ROOT + "options/").data
    assert options["accounts"] == [] and options["my_assignment"] is not None


@pytest.mark.django_db
def test_admin_sets_region_responsibilities_and_hours():
    admin = account("Admin", True); api = client(admin)
    kr = person("KR 책임", "KR"); eu = person("EU 책임", "EU")
    response = api.put(ROOT + "responsibilities/", {"revision": revision(), "responsibility": {"country_code": "KR", "team_lead": kr.pk, "group_lead": kr.pk, "work_start": "08:00", "work_end": "17:00"}}, format="json")
    assert response.status_code == 200, response.data
    saved = StaffResponsibility.objects.get(country_code="KR")
    assert saved.team_lead_id == kr.pk and saved.work_start.isoformat() == "08:00:00"
    invalid = api.put(ROOT + "responsibilities/", {"revision": revision(), "responsibility": {"country_code": "KR", "group_lead": eu.pk}}, format="json")
    assert invalid.status_code == 400
    member = account("Plain")
    assert client(member).put(ROOT + "responsibilities/", {"revision": revision(), "responsibility": {"country_code": "KR"}}, format="json").status_code == 403


@pytest.mark.django_db
def test_trend_company_filter_uses_dynamic_company_column():
    admin = account("Admin", True); api = client(admin)
    column = StaffColumn.objects.create(label="소속사", position=1)
    StaffChoice.objects.create(column=column, kind=column.key, value="솔로몬텍")
    person("A", deployment_date=date(2026, 1, 1), custom_values={column.key: "솔로몬텍"})
    person("B", deployment_date=date(2026, 1, 1), custom_values={column.key: "다른 회사"})
    result = api.get(ROOT + "trend/", {"month": "2026-11", "company": "솔로몬텍"})
    assert result.status_code == 200
    assert result.data["companies"] == ["다른 회사", "솔로몬텍"]
    assert result.data["months"][-1]["headcount"] == 1
    assert result.data["months"][1]["movement_names"]["KR"] == {"gains": ["A"], "losses": []}


@pytest.mark.django_db
def test_account_and_staff_names_stay_synchronized_for_name_login():
    admin = account("Admin", True); user = account("Before")
    row = person("Before", user=user)
    response = client(admin).patch(ROOT, {"revision": revision(), "person": {"id": row.pk, "staff_name": "After"}}, format="json")
    assert response.status_code == 200, response.data
    user.refresh_from_db(); assert user.first_name == user.username == "After"


@pytest.mark.django_db
def test_trend_uses_assignment_dates_even_when_legacy_totals_exist():
    api = client(account("Admin", True))
    person("업무 종료", hire_date=date(2024, 1, 5), deployment_date=date(2024, 1, 20),
           assignment_end_date=date(2024, 2, 10), resignation_date=date(2024, 3, 1))
    person("배치 없는 입사자", hire_date=date(2024, 2, 3))
    person("유럽 인력", country="EU", hire_date=date(2024, 2, 3), deployment_date=date(2024, 2, 6))
    StaffHeadcountRecord.objects.create(period_month=date(2024, 1, 1), country_code="KR",
                                        headcount=8, entries=7, exits=6)
    response = api.get(ROOT + "trend/", {"month": "2024-03", "country": "KR"})
    assert response.status_code == 200
    jan, feb, mar = response.data["months"][-3:]
    assert (jan["hires"], jan["deployments"], jan["headcount"], jan["recorded"]) == (1, 1, 1, False)
    assert (feb["hires"], feb["assignment_ends"], feb["resignations"], feb["headcount"]) == (1, 1, 0, 0)
    assert (mar["resignations"], mar["assignment_ends"], mar["headcount"]) == (1, 0, 0)


@pytest.mark.django_db
def test_regional_changes_compare_headcounts_including_before_the_first_month():
    api = client(account("Admin", True))
    person("유럽 인력", country="EU", deployment_date=date(2023, 11, 1),
           assignment_end_date=date(2024, 2, 1))
    for month, count in [(date(2023, 12, 1), 9), (date(2024, 1, 1), 7)]:
        StaffHeadcountRecord.objects.create(period_month=month, country_code="KR", headcount=count)

    months = api.get(ROOT + "trend/", {"month": "2024-12"}).data["months"]
    assert len(months) == 12
    jan, feb = months[:2]
    assert jan["month"] == "2024-01" and jan["headcount"] == 1
    assert jan["regions"] == {
        "KR": {"headcount": 0, "change": 0, "recorded": False},
        "EU": {"headcount": 1, "change": 0, "recorded": False},
        "NA": {"headcount": 0, "change": 0, "recorded": False},
    }
    assert feb["regions"]["EU"]["change"] == -1


@pytest.mark.django_db
def test_future_region_without_a_record_has_no_count_or_change(monkeypatch):
    monkeypatch.setattr("features.staff.overview_views.local_today", lambda region: date(2024, 1, 31))
    api = client(account("Admin", True))
    StaffHeadcountRecord.objects.create(period_month=date(2024, 3, 1), country_code="KR", headcount=2)
    mar = api.get(ROOT + "trend/", {"month": "2024-03"}).data["months"][-1]
    assert mar["regions"]["KR"] == {"headcount": None, "change": None, "recorded": False}
    assert mar["regions"]["EU"] == {"headcount": None, "change": None, "recorded": False}


@pytest.mark.django_db
def test_simultaneous_regional_entry_and_exit_are_both_reported():
    api = client(account("Admin", True))
    person("A", deployment_date=date(2024, 5, 1), assignment_end_date=date(2024, 6, 2),
           resignation_date=date(2024, 7, 1))
    person("B", deployment_date=date(2024, 6, 5))
    june, july = api.get(ROOT + "trend/", {"month": "2024-07"}).data["months"][-2:]
    assert june["regions"]["KR"]["change"] == 0
    assert june["movements"]["KR"] == {"gains": 1, "losses": 1}
    assert june["movement_names"]["KR"] == {"gains": ["B"], "losses": ["A"]}
    assert july["movements"]["KR"] == {"gains": 0, "losses": 0}
    assert july["movement_names"]["KR"] == {"gains": [], "losses": []}


@pytest.mark.django_db
def test_employment_dates_do_not_move_operating_headcount():
    api = client(account("Admin", True))
    person("A", hire_date=date(2024, 1, 1), deployment_date=date(2024, 2, 1),
           resignation_date=date(2024, 3, 1), assignment_end_date=date(2024, 4, 1))
    months = api.get(ROOT + "trend/", {"month": "2024-04"}).data["months"][-4:]
    assert [(m["entries"], m["exits"], m["headcount"]) for m in months] == [
        (0, 0, 0), (1, 0, 1), (0, 0, 1), (0, 1, 0),
    ]


@pytest.mark.django_db
def test_current_headcounts_use_each_regions_today_independently_of_selected_month(monkeypatch):
    monkeypatch.setattr("features.staff.overview_views.local_today",
                        lambda region: date(2026, 11, 30) if region == "NA" else date(2026, 12, 1))
    api = client(account("Admin", True))
    person("현재 북미", country="NA", deployment_date=date(2026, 11, 1))
    person("북미 예정", country="NA", deployment_date=date(2026, 12, 1))
    person("종료", country="NA", deployment_date=date(2026, 10, 1), assignment_end_date=date(2026, 11, 30))
    person("한국 투입", deployment_date=date(2026, 12, 1))
    person("날짜 미등록", country="EU")
    for month in ["2026-12", "2025-01"]:
        response = api.get(ROOT + "trend/", {"month": month})
        assert response.status_code == 200
        assert response.data["current_headcounts"] == {"KR": 1, "EU": 0, "NA": 1}
    december = api.get(ROOT + "trend/", {"month": "2026-12"}).data
    assert december["months"][-1]["regions"]["NA"]["headcount"] is None
    assert december["months"][-1]["movement_names"]["NA"] is None
    assert december["months"][-2]["movement_names"]["NA"] == {"gains": ["현재 북미"], "losses": ["종료"]}


@pytest.mark.django_db
def test_north_american_employment_uses_korean_date_at_month_boundary(monkeypatch):
    # 한국은 12월 1일, 북미는 아직 11월 30일입니다.
    monkeypatch.setattr("features.staff.serializers.timezone.now",
                        lambda: datetime(2026, 11, 30, 15, 30, tzinfo=timezone.utc))
    api = client(account("Admin", True))
    ended = person("지난달 퇴사", country="NA", resignation_date=date(2026, 11, 30))
    last_day = person("오늘 퇴사", country="NA", resignation_date=date(2026, 12, 1))
    person("오늘 입사", country="NA", hire_date=date(2026, 12, 1), deployment_date=date(2026, 12, 1))

    response = api.get("/api/operations/current/?month=2026-12")
    staff = {row["id"]: row for row in response.data["staff"]}
    assert staff[ended.pk]["employment_status"] == "retired"
    assert staff[last_day.pk]["employment_status"] == "employed"

    december = api.get(ROOT + "trend/", {"month": "2026-12", "country": "NA"}).data["months"][-1]
    assert (december["hires"], december["resignations"], december["deployments"], december["future"]) == (1, 1, 0, False)
