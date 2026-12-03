from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.roles import is_admin, record_activity, staff_edit_countries
from reporting.history import capture_history
from reporting.months import parse_month
from reporting.services import lock_state, check_revision, bump, record_log
from .models import StaffAssignment, StaffResponsibility, StaffColumn
from .serializers import ResponsibilitySerializer, local_today
from .items import choice_rows, column_order, item_catalog


@method_decorator(csrf_protect, name='dispatch')
class StaffView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not request.user.is_active:
            raise PermissionDenied('활성 회원만 사용할 수 있습니다.')
        if request.method in ('POST', 'PATCH', 'PUT', 'DELETE') and not isinstance(request.data, dict):
            raise ValidationError('객체 형식으로 요청하세요.')


def country_filter(request):
    country = request.query_params.get('country', '')
    if country and country not in ('KR', 'EU', 'NA'):
        raise ValidationError('권역은 KR·EU·NA 중에서 선택하세요.')
    return country


def changed(request, state, summary, before=None, after=None, action='update', target=''):
    bump(state)
    record_log(request, 'staff', action, summary, before=before, after=after)
    record_activity(request, action, summary, 'staff', target, before=before, after=after)


class StaffOptionsView(StaffView):
    def get(self, request):
        profile = StaffAssignment.objects.filter(account=request.user).first()
        accounts = []
        if is_admin(request.user):
            accounts = [{'id': user.pk, 'name': user.get_full_name() or user.username, 'username': user.username, 'email': user.email}
                        for user in get_user_model().objects.filter(is_active=True).order_by('first_name', 'username')]
        return Response({
            'my_assignment': profile.pk if profile else None,
            'can_manage_choices': is_admin(request.user),
            'choices': choice_rows(),
            'items': item_catalog(), 'column_order': column_order(),
            'accounts': accounts,
            'responsibilities': ResponsibilitySerializer(StaffResponsibility.objects.select_related(
                'site_representative__staff', 'team_lead__staff', 'group_lead__staff'), many=True).data,
        })


class ResponsibilityView(StaffView):
    @transaction.atomic
    def put(self, request):
        raw = request.data.get('responsibility')
        if not isinstance(raw, dict) or raw.get('country_code') not in staff_edit_countries(request.user):
            raise PermissionDenied('관리 권역의 책임자만 지정할 수 있습니다.')
        if 'site_representative' in raw and not is_admin(request.user):
            raise PermissionDenied('현장대리인은 관리자만 지정할 수 있습니다.')
        state = lock_state()
        check_revision(state, request.data.get('revision'))
        capture_history(request, 'staff')
        instance = StaffResponsibility.objects.filter(pk=raw['country_code']).first()
        before = dict(ResponsibilitySerializer(instance).data) if instance else None
        serializer = ResponsibilitySerializer(instance, data=raw, partial=instance is not None)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        after = dict(ResponsibilitySerializer(instance).data)
        changed(request, state, f'{instance.country_code} 권역 책임자 변경', before=before, after=after, target=instance.country_code)
        return Response({'revision': state.revision, 'responsibility': after})


def region_month_counts(people, first, cutoff, *, employment_cutoff):
    hires = resignations = assignment_ends = headcount = 0
    gains, losses = [], []
    for name, hire, resignation, deployment, assignment_end in people:
        if deployment and assignment_end and deployment <= assignment_end and first <= assignment_end <= cutoff:
            losses.append(name)
        hires += bool(hire and first <= hire <= employment_cutoff)
        resignations += bool(resignation and first <= resignation <= employment_cutoff)
        if deployment and first <= deployment <= cutoff:
            gains.append(name)
        assignment_ends += bool(assignment_end and first <= assignment_end <= cutoff)
        headcount += bool(deployment and deployment <= cutoff
                          and (not assignment_end or assignment_end > cutoff))
    deployments, operating_exits = len(gains), len(losses)
    return {
        'headcount': headcount, 'hires': hires, 'resignations': resignations,
        'deployments': deployments, 'assignment_ends': assignment_ends,
        'entries': deployments, 'exits': operating_exits, 'net': deployments - operating_exits,
        'operating_exits': operating_exits,
    }, {'gains': sorted(gains), 'losses': sorted(losses)}


class StaffTrendView(StaffView):
    def get(self, request):
        country = country_filter(request)
        end = parse_month(request.query_params.get('month'))
        if not 2 <= end.year <= 9998:
            raise ValidationError('지원하지 않는 조회 연도입니다.')
        company = request.query_params.get('company', '')
        company_column = StaffColumn.objects.filter(label__iexact='소속사').first()
        rows = StaffAssignment.objects.all()
        if country:
            rows = rows.filter(country_code=country)
        if company:
            if company_column is None:
                rows = rows.none()
            else:
                rows = rows.filter(**{f'custom_values__{company_column.key}': company})
        regions = [country] if country else ['KR', 'EU', 'NA']
        people = {region: [] for region in regions}
        missing = 0
        for region, name, hire, resignation, deployment, assignment_end in rows.values_list(
            'country_code', 'staff__staff_name', 'hire_date', 'resignation_date', 'deployment_date', 'assignment_end_date'
        ):
            people[region].append((name, hire, resignation, deployment, assignment_end))
            missing += deployment is None

        # 첫 표시 월의 증감에도 전월 인원이 필요합니다.
        months = []
        for offset in range(12, -1, -1):
            index = end.year * 12 + end.month - 1 - offset
            months.append(date(index // 12, index % 12 + 1, 1))
        today = {region: local_today(region) for region in regions}
        korea_today = today['KR'] if 'KR' in today else local_today('KR')
        current_headcounts = {}
        for region, region_today in today.items():
            counts, _ = region_month_counts(people[region], region_today, region_today, employment_cutoff=korea_today)
            current_headcounts[region] = counts['headcount']
        previous = {}
        result = []
        for first in months:
            last = (first.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            employment_cutoff = min(last, korea_today)
            breakdown = {}
            movements = {}
            movement_names = {}
            totals = {}
            for region in regions:
                cutoff = min(last, today[region])
                counts, names = region_month_counts(people[region], first, cutoff, employment_cutoff=employment_cutoff)
                for key, value in counts.items():
                    totals[key] = totals.get(key, 0) + value
                headcount = counts['headcount'] if first <= today[region] else None
                before = previous.get(region)
                breakdown[region] = {
                    'headcount': headcount,
                    'change': headcount - before if headcount is not None and before is not None else None,
                    'recorded': False,
                }
                movements[region] = {
                    'gains': counts['entries'], 'losses': counts['operating_exits'],
                } if headcount is not None else None
                movement_names[region] = names if headcount is not None else None
                previous[region] = headcount
            if first != months[0]:
                result.append({
                    'month': first.isoformat()[:7], **totals, 'regions': breakdown, 'movements': movements,
                    'movement_names': movement_names,
                    'recorded': False,
                    'future': first > korea_today and all(row['headcount'] is None for row in breakdown.values()),
                })
        companies = []
        if company_column is not None:
            companies = sorted({
                str(values.get(company_column.key))
                for values in StaffAssignment.objects.values_list('custom_values', flat=True)
                if values.get(company_column.key)
            })
        return Response({'months': result, 'current_headcounts': current_headcounts, 'missing_dates': missing, 'grouping': '현재 권역·소속사 기준',
                         'companies': companies})
