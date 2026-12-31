from django.utils import timezone

from features.regional_handovers.models import RegionalHandover
from features.regional_requests.models import RegionalRequest
from reporting.months import month_label

from .models import RegionalNotice


RELATED_FIELDS = {
    "notice": "related_ids",
    "request": "related_request_ids",
    "incident": "related_incident_ids",
}


def related_rows(kind, *, month=None, ids=None):
    if kind == "incident":
        rows = RegionalHandover.objects.filter(category="issue").defer("content_html")
        rows = rows.for_month(month) if month else rows.filter(pk__in=ids)
        for row in rows:
            yield {"kind": kind, "id": row.pk, "title": row.title, "region": row.region,
                   "month": month_label(row.effective_month), "date": row.effective_date.isoformat()}
        return

    if kind == "request":
        rows = RegionalRequest.objects.select_related("numbering").defer("content_html")
    else:
        rows = RegionalNotice.objects.select_related("region").defer("content", "attachments")
    rows = rows.filter(period_month=month) if month else rows.filter(pk__in=ids)
    for row in rows:
        item = {"kind": kind, "id": row.pk, "title": row.title, "month": month_label(row.period_month)}
        if kind == "request":
            yield {**item, "region": row.region, "date": timezone.localdate(row.schedule_start).isoformat(),
                   "ticket": str(row.numbering) if hasattr(row, "numbering") else None}
        else:
            yield {**item, "region": row.country, "date": timezone.localdate(row.scheduled_at).isoformat()}


def add_related_items(data, authenticated):
    # Resolve all selected IDs in one query per type, independent of the displayed month.
    for item in data:
        item["related_items"] = []
    for kind, field in RELATED_FIELDS.items():
        if not authenticated and kind != "notice":
            for item in data:
                item.pop(field, None)
            continue
        ids = {pk for item in data for pk in item[field]}
        if not ids:
            continue
        found = {row["id"]: row for row in related_rows(kind, ids=ids)}
        for item in data:
            item["related_items"].extend(found[pk] for pk in item[field] if pk in found)
