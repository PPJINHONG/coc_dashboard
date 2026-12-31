from collections import Counter
from zoneinfo import ZoneInfo

from django.db import migrations


def number_existing_requests(apps, schema_editor):
    database = schema_editor.connection.alias
    requests = apps.get_model("regional_requests", "RegionalRequest").objects.using(database)
    changes = apps.get_model("reporting", "ChangeLog").objects.using(database)
    numbers = apps.get_model("regional_requests", "RegionalRequestTicketNumber").objects.using(database)
    recorded_at = {}
    # A created request can carry a manually entered request date. Prefer the audit timestamp.
    registrations = changes.filter(
        section="regional_requests", action="create",
        after_data__has_keys=["id", "requested_at", "schedule_start"],
    ).order_by("created_at", "pk").values_list("after_data__id", "created_at")
    for request_id, created_at in registrations.iterator():
        if type(request_id) is int and request_id > 0:
            recorded_at.setdefault(request_id, created_at)

    for request_id, requested_at in requests.values_list("pk", "requested_at").iterator():
        recorded_at.setdefault(request_id, requested_at)

    kst = ZoneInfo("Asia/Seoul")
    last = Counter()
    for request_id, month, sequence in numbers.values_list("request_id", "month", "sequence").iterator():
        recorded_at.pop(request_id, None)
        last[month] = max(last[month], sequence)
    assignments = []
    for request_id, registered_at in sorted(recorded_at.items()):
        month = registered_at.astimezone(kst).date().replace(day=1)
        last[month] += 1
        assignments.append(numbers.model(request_id=request_id, month=month, sequence=last[month]))
    numbers.bulk_create(assignments, batch_size=1000)


class Migration(migrations.Migration):
    dependencies = [
        ("regional_requests", "0006_regionalrequestticketnumber"),
    ]

    operations = [
        migrations.RunPython(number_existing_requests, reverse_code=migrations.RunPython.noop),
    ]
