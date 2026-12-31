from datetime import datetime, time, timedelta
from signal import SIGTERM, signal
from threading import Event

from django.core.management.base import BaseCommand
from django.db import connections
from django.utils import timezone

from ...rollover import start_resource_month


class Command(BaseCommand):
    help = '시작 시점과 매월 1일 한국 시간 자정에 인프라 자원 목록을 초기화합니다.'

    def handle(self, *args, **options):
        stopped = Event()
        signal(SIGTERM, lambda *_: stopped.set())
        while not stopped.is_set():
            today = timezone.localdate()
            following = (today.replace(day=28) + timedelta(days=4)).replace(day=1)
            midnight = timezone.make_aware(datetime.combine(following, time.min))
            start_resource_month()
            connections.close_all()
            stopped.wait(max(0, (midnight - timezone.now()).total_seconds()))
