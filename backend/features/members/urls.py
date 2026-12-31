from django.urls import path

from .profile import AvatarView, ProfileEmailView
from .views import MembersView, MemberView, MemberPasswordResetView

urlpatterns = [
    path("profile/email/", ProfileEmailView.as_view()),
    path("members/<int:pk>/avatar/", AvatarView.as_view()),
    path('members/', MembersView.as_view()),
    path('members/<int:pk>/', MemberView.as_view()),
    path('members/<int:pk>/reset-password/', MemberPasswordResetView.as_view()),
]
