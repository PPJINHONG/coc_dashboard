from django.urls import path

from .views import WorkResultBatchView, WorkResultView


urlpatterns = [
    path('work_results/', WorkResultBatchView.as_view()),
    path('work_results/<str:category>/<str:country_code>/', WorkResultView.as_view()),
]
