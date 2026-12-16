from django.contrib.auth import get_user_model
from rest_framework.permissions import BasePermission
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from core.roles import ROLES, can_write, is_admin
from database_admin.accounts import AccountPasswordResetView, AccountsView, AccountView, AccountSerializer, account_context


class MemberManager(BasePermission):
    message = "회원관리는 활성 관리자만 사용할 수 있습니다."

    def has_permission(self, request, view):
        return is_admin(request.user)


class MemberAccess(BasePermission):
    message = "본인 회원 정보만 수정할 수 있습니다."

    def has_permission(self, request, view):
        if is_admin(request.user):
            return True
        return can_write(request.user) and (
            request.method in ("GET", "HEAD", "OPTIONS")
            or (request.method == "PATCH" and view.kwargs.get("pk") == request.user.pk)
        )


class MemberAccountSerializer(AccountSerializer):
    def get_can_edit(self, obj):
        actor = self.context["request"].user
        if is_admin(actor):
            return super().get_can_edit(obj)
        return actor.pk == obj.pk and can_write(actor)

    def validate(self, attrs):
        actor = self.context["request"].user
        if is_admin(actor):
            if self.instance and self.instance.pk == actor.pk and set(self.initial_data) == {"email"}:
                return attrs
            return super().validate(attrs)
        if not self.instance or not self.get_can_edit(self.instance):
            raise PermissionDenied("본인 회원 정보만 수정할 수 있습니다.")
        if set(self.initial_data) - {"name", "email"}:
            raise PermissionDenied("이름과 이메일만 수정할 수 있습니다.")
        return attrs


class MemberDirectorySerializer(MemberAccountSerializer):
    class Meta(AccountSerializer.Meta):
        fields = ["id", "name", "username", "email", "role", "is_active", "can_edit"]
        read_only_fields = fields


class MembersView(AccountsView):
    permission_classes = [MemberAccess]

    def get(self, request):
        accounts = get_user_model().objects.order_by("first_name", "id")
        admin = is_admin(request.user)
        serializer = AccountSerializer if admin else MemberDirectorySerializer
        context = account_context(request) if admin else {"request": request}
        return Response({
            "accounts": serializer(accounts, many=True, context=context).data,
            "assignable_roles": [{"value": role, "label": label} for role, label in ROLES] if admin else [],
        })


class MemberView(AccountView):
    permission_classes = [MemberAccess]
    serializer_class = MemberAccountSerializer


class MemberPasswordResetView(AccountPasswordResetView):
    permission_classes = [MemberManager]
