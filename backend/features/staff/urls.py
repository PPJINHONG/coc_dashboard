from django.urls import path

from . import views
from .overview_views import StaffOptionsView, ResponsibilityView, StaffTrendView
from .choice_views import StaffChoicesView, StaffColumnsView

# /api/ 아래에 자동 연결됩니다.
urlpatterns = [
    path('operations/staff/', views.StaffEditView.as_view()),
    path('operations/staff/<int:pk>/', views.StaffDetailView.as_view()),
    path('operations/staff/options/', StaffOptionsView.as_view()),
    path('operations/staff/choices/', StaffChoicesView.as_view()),
    path('operations/staff/choices/<int:pk>/', StaffChoicesView.as_view()),
    path('operations/staff/columns/', StaffColumnsView.as_view()),
    path('operations/staff/columns/<str:key>/', StaffColumnsView.as_view()),
    path('operations/staff/responsibilities/', ResponsibilityView.as_view()),
    path('operations/staff/trend/', StaffTrendView.as_view()),
]
