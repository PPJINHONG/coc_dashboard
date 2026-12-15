from django.urls import path

from . import views
from .work_progress import (
    WorkProgressImageServeView, WorkProgressImageUploadView, WorkProgressReportView, WorkProgressView,
)


urlpatterns = [
    path("operations/regional_handovers/work-progress/", WorkProgressView.as_view()),
    path("operations/regional_handovers/work-progress/report/", WorkProgressReportView.as_view()),
    path("operations/regional_handovers/work-progress/images/", WorkProgressImageUploadView.as_view()),
    path("operations/regional_handovers/work-progress/images/<int:pk>/", WorkProgressImageServeView.as_view()),
    path("operations/regional_handovers/", views.RegionalHandoverListCreateView.as_view()),
    path("operations/regional_handovers/images/", views.ImageUploadView.as_view()),
    path("operations/regional_handovers/images/<int:pk>/", views.ImageServeView.as_view()),
    path("operations/regional_handovers/<int:pk>/", views.RegionalHandoverDetailView.as_view()),
]
