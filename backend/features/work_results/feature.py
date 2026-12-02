from reporting.registry import Feature, Section

from .models import WorkResult
from .serializers import WorkResultSerializer


FEATURE = Feature(
    tabs=('work_results',),
    tables={'ops_work_results': '수행내역서'},
    sections=(Section(key='work_results', model=WorkResult, serializer=WorkResultSerializer,
                      unique_fields=('country_code', 'category')),),
)
