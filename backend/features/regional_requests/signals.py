from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver
from django.utils import timezone

from reporting.services import lock_state

from .models import RegionalRequest, RegionalRequestImage, RegionalRequestTicketNumber


@receiver(post_save, sender=RegionalRequest)
def assign_ticket_number(sender, instance, created, raw, **kwargs):
    if not created or raw:
        return
    with transaction.atomic():
        lock_state()
        numbers = RegionalRequestTicketNumber.objects
        if numbers.filter(request_id=instance.pk).exists():
            return
        month = timezone.localdate(timezone=ZoneInfo("Asia/Seoul")).replace(day=1)
        last = numbers.filter(month=month).order_by("-sequence").values_list("sequence", flat=True).first()
        numbers.create(request_id=instance.pk, month=month, sequence=(last or 0) + 1)


@receiver(post_delete, sender=RegionalRequestImage)
def delete_image_file_after_commit(sender, instance, **kwargs):
    if not instance.file:
        return
    storage = instance.file.storage
    name = instance.file.name
    transaction.on_commit(lambda: storage.delete(name))
