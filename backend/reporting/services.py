"""운영 데이터 저장에 쓰는 공통 도구: 동시 수정 버전, 변경 이력, 작업자 이름."""

from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.fields import DateTimeField

from .models import ChangeLog, DataState


class Conflict(APIException):
    status_code = 409
    default_detail = '다른 변경 사항이 있습니다. 최신 데이터를 불러온 뒤 다시 수정하세요.'


def lock_state():
    DataState.objects.get_or_create(pk=1)
    return DataState.objects.select_for_update().get(pk=1)


def actor(user):
    if user.is_authenticated:
        return {'actor_name': user.get_full_name() or user.username, 'actor_username': user.username}
    return {'actor_name': '개발 사용자', 'actor_username': 'development'}


def record_log(request, section, action, summary, before=None, after=None, month=None, *, user=None):
    """운영 변경 이력을 남깁니다. 월별 기능 데이터는 기준 월(month, 그 달 1일)을 함께 저장합니다."""
    from .history import restore_delta
    if action == 'update' and before == after and not getattr(request, '_history_before', None):
        return None
    return ChangeLog.objects.create(section=section, action=action, summary=summary[:300], before_data=before or {}, after_data=after or {},
                             restore_data=restore_delta(request, section),
                             period_month=month, **actor(user or request.user))


def check_revision(state, revision):
    if type(revision) is not int or revision != state.revision:
        raise Conflict()


def record_conflict_message(section, row):
    editor = ChangeLog.objects.filter(
        section=section,
        action__in=['create', 'update', 'restore'],
        restore_data__changes__contains=[{
            'model': row._meta.label_lower,
            'pk': str(row.pk),
            'after': {'updated_at': row.updated_at.isoformat()},
        }],
    ).values_list('actor_name', flat=True).first()
    if not editor:
        # 단일 행 이력은 이름만 바꾼 StaffAssignment처럼 복구 원본이 다른 모델에 있을 수 있습니다.
        editor = ChangeLog.objects.filter(
            section=section, action='update', after_data__id=row.pk,
            after_data__updated_at=DateTimeField().to_representation(row.updated_at),
        ).values_list('actor_name', flat=True).first()
    if editor:
        return f'{editor}님이 이 항목을 먼저 수정했습니다. 최신 내용을 확인한 뒤 다시 편집해 주세요.'
    return '다른 세션에서 이 항목을 먼저 수정했습니다. 최신 내용을 확인한 뒤 다시 편집해 주세요.'


def record_version_changed(row, expected):
    try:
        timestamp = parse_datetime(expected) if isinstance(expected, str) else None
    except ValueError:
        timestamp = None
    if timestamp is None or timestamp.utcoffset() is None:
        raise ValidationError({'expected_updated_at': '수정 전 갱신 시각을 확인해 주세요.'})
    return timestamp != row.updated_at


def check_record_version(request, section, row, *, legacy_state=None):
    if 'expected_updated_at' in request.data:
        if record_version_changed(row, request.data['expected_updated_at']):
            raise Conflict(record_conflict_message(section, row))
    elif legacy_state is not None:
        check_revision(legacy_state, request.data.get('revision'))


def bump(state):
    state.revision += 1
    state.save(update_fields=['revision', 'updated_at'])
