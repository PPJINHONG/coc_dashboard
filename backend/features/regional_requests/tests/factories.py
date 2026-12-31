from features.staff.models import StaffAssignment
from reporting.models import StaffMember


def register_staff(*names):
    for name in names:
        member, _ = StaffMember.objects.get_or_create(staff_name=name)
        StaffAssignment.objects.get_or_create(staff=member, defaults={"country_code": "KR"})
