from django.contrib.auth import get_user_model
from rest_framework.permissions import BasePermission
from rest_framework import serializers
from rest_framework.response import Response

from core.roles import ROLES, is_admin
from database_admin.accounts import AccountPasswordResetView, AccountsView, AccountView, AccountSerializer, account_context


class MemberManager(BasePermission):
    message = "회원관리는 활성 관리자만 사용할 수 있습니다."

    def has_permission(self, request, view):
        return is_admin(request.user)


class MemberAccountSerializer(AccountSerializer):
    avatar = serializers.CharField(source="avatar.value", read_only=True, allow_null=True)

    class Meta(AccountSerializer.Meta):
        fields = AccountSerializer.Meta.fields + ["avatar"]

    def validate(self, attrs):
        if self.instance == self.context["request"].user and set(self.initial_data) == {"email"}:
            return attrs
        return super().validate(attrs)


class MembersView(AccountsView):
    permission_classes = [MemberManager]

    def get(self, request):
        accounts = get_user_model().objects.select_related("avatar").defer("avatar__photo").order_by("first_name", "id")
        return Response({
            "accounts": MemberAccountSerializer(accounts, many=True, context=account_context(request)).data,
            "assignable_roles": [{"value": role, "label": label} for role, label in ROLES],
        })


class MemberView(AccountView):
    permission_classes = [MemberManager]
    serializer_class = MemberAccountSerializer


class MemberPasswordResetView(AccountPasswordResetView):
    permission_classes = [MemberManager]
