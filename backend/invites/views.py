from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from reporting.permissions import OperationsAdministrator
from reporting.services import record_log

from . import services
from .models import Invite


def _name(user):
    if user is None:
        return "탈퇴한 사용자"
    return user.first_name or user.username


def invite_create_serializer(user, data):
    """권한에 따라 고를 수 있는 기간·인원이 다릅니다. 범위 밖 값은 400으로 거절합니다."""
    options = services.invite_options(user)

    class InviteCreateSerializer(serializers.Serializer):
        expires_days = serializers.ChoiceField(
            choices=options["expires_days"], default=options["default_expires_days"]
        )
        max_uses = serializers.ChoiceField(choices=options["max_uses"], default=options["default_max_uses"])

    return InviteCreateSerializer(data=data)


def options_payload(user):
    options = services.invite_options(user)
    return {
        "expires_days": list(options["expires_days"]),
        "max_uses": list(options["max_uses"]),
        "default_expires_days": options["default_expires_days"],
        "default_max_uses": options["default_max_uses"],
    }


def invite_payload(invite: Invite):
    current_status = invite.status()
    return {
        "id": invite.id,
        "token_hint": invite.token_hint,
        "created_by_name": _name(invite.created_by),
        "created_at": invite.created_at,
        "expires_at": invite.expires_at,
        "max_uses": invite.max_uses,
        "use_count": invite.use_count,
        "status": current_status,
        "can_reveal": current_status == "active" and bool(invite.token_nonce),
        "joined": [_name(use.user) for use in invite.uses.all()],
    }


def _visible_invites(user):
    return Invite.objects.select_related("created_by").prefetch_related("uses__user")


class InviteListCreateView(APIView):
    """활성 관리자만 초대 목록을 보고 링크를 발급할 수 있습니다."""

    permission_classes = [OperationsAdministrator]

    def get(self, request):
        return Response([invite_payload(invite) for invite in _visible_invites(request.user)[:50]])

    @transaction.atomic
    def post(self, request):
        serializer = invite_create_serializer(request.user, request.data)
        serializer.is_valid(raise_exception=True)
        invite, token = services.create_invite(
            request.user, serializer.validated_data["expires_days"], serializer.validated_data["max_uses"]
        )
        record_log(request, "invites", "create", f"초대 링크 #{invite.pk} 발급", after={
            "id": invite.pk, "expires_at": invite.expires_at.isoformat(), "max_uses": invite.max_uses,
        })
        return Response({**invite_payload(invite), "token": token}, status=status.HTTP_201_CREATED,
                        headers={"Cache-Control": "private, no-store"})


class InviteLinkView(APIView):
    permission_classes = [OperationsAdministrator]

    def get(self, request, pk):
        invite = get_object_or_404(Invite, pk=pk)
        token = services.recover_invite_token(invite)
        if not token:
            return Response({"detail": "이 초대 링크를 다시 조회할 수 없습니다."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"token": token}, headers={"Cache-Control": "private, no-store"})


class InviteOptionsView(APIView):
    """초대 창이 보여 줄 기간·인원 선택지입니다. 일반 팀원과 관리자가 다릅니다."""

    permission_classes = [OperationsAdministrator]

    def get(self, request):
        return Response(options_payload(request.user))


class InviteRevokeView(APIView):
    """옵저버(읽기 전용)는 본인이 예전에 만든 초대도 취소할 수 없습니다."""

    permission_classes = [OperationsAdministrator]

    @transaction.atomic
    def post(self, request, pk):
        invite = get_object_or_404(_visible_invites(request.user).select_for_update(of=("self",)), pk=pk)
        if invite.revoked_at is None:
            before = {"id": invite.pk, "status": invite.status()}
            invite.revoked_at = timezone.now()
            invite.save(update_fields=["revoked_at"])
            record_log(request, "invites", "update", f"초대 링크 #{invite.pk} 취소", before=before, after={"id": invite.pk, "status": invite.status()})
        return Response(invite_payload(invite))


class InviteCheckView(APIView):
    """가입 화면이 링크를 열 때 초대가 유효한지 확인합니다."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, token):
        invite, state = services.find_invite(token)
        if invite is None:
            return Response({"detail": services.STATUS_MESSAGES[state], "status": state}, status=404)
        return Response({"status": "active", "inviter_name": _name(invite.created_by), "expires_at": invite.expires_at})
