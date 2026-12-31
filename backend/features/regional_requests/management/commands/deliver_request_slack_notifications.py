from signal import SIGTERM, signal
from threading import Event

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import close_old_connections

from ...slack import deliver_next_notification


class Command(BaseCommand):
    help = "Deliver pending regional request notifications to Slack."

    def handle(self, *args, **options):
        stopped = Event()
        signal(SIGTERM, lambda *_: stopped.set())
        if not settings.SLACK_REQUEST_WEBHOOK_URL:
            self.stdout.write("Slack request notifications are disabled.")
            stopped.wait()
            return

        while not stopped.is_set():
            close_old_connections()
            delivered = deliver_next_notification()
            stopped.wait(1 if delivered else 2)
