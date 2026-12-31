from io import BytesIO

from django.contrib.auth import get_user_model
from django.utils.crypto import constant_time_compare
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from PIL import Image, ImageOps
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.avatars import icon_value
from core.models import ProfileAvatar
from core.roles import can_manage_account, can_write, is_admin, record_activity
from core.serializers import MeSerializer, validate_account_email
from reporting.services import record_log


class ProfileEmailView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def patch(self, request):
        if set(request.data) != {"email"}:
            raise ValidationError("이메일만 변경할 수 있습니다.")
        user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
        before = {"email": user.email}
        user.email = validate_account_email(request.data["email"], user)
        try:
            user.save(update_fields=["email"])
        except IntegrityError as exc:
            raise ValidationError("이미 사용 중인 이메일입니다.") from exc
        after = {"email": user.email}
        record_activity(request, "update", "이메일 변경", "account", user.pk, before=before, after=after)
        record_log(request, "members", "update", "이메일 변경", before=before, after=after)
        return Response(MeSerializer(user).data)


def thumbnail(upload):
    if upload.size > 5 * 1024 * 1024:
        raise ValidationError("사진은 5MB까지 업로드할 수 있습니다.")
    try:
        with Image.open(upload, formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 25000000:
                raise ValidationError("사진은 2,500만 화소까지 지원합니다.")
            image.thumbnail((768, 768))
            square = ImageOps.fit(ImageOps.exif_transpose(image), (384, 384))
            output = BytesIO()
            square.save(output, "WEBP", quality=88)
            return output.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValidationError("JPG, PNG 또는 WebP 사진을 선택하세요.") from exc


class AvatarView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        if "icon" in request.query_params:
            avatar = get_object_or_404(ProfileAvatar, user_id=pk, user__is_active=True, preset="")
            if not can_write(request.user) or not constant_time_compare(
                request.get_full_path(), icon_value(avatar, request.user)
            ):
                raise PermissionDenied()
            with Image.open(BytesIO(avatar.photo)) as image:
                output = BytesIO()
                image.resize((48, 48), Image.Resampling.LANCZOS).save(output, "WEBP")
            response = HttpResponse(output.getvalue(), content_type="image/webp")
            response["Cache-Control"] = "private, max-age=300"
        else:
            if request.user.pk != pk and not is_admin(request.user):
                raise PermissionDenied()
            avatar = get_object_or_404(ProfileAvatar, user_id=pk, preset="")
            response = HttpResponse(bytes(avatar.photo), content_type="image/webp")
            response["Cache-Control"] = "private, no-store"
        return response

    def put(self, request, pk):
        if request.user.pk != pk and not is_admin(request.user):
            raise PermissionDenied()
        if set(request.data) == {"photo"} and "photo" in request.FILES:
            preset, photo = "", thumbnail(request.FILES["photo"])
        elif set(request.data) == {"preset"} and request.data["preset"] in [f"{n:02d}" for n in range(1, 13)]:
            preset, photo = request.data["preset"], b""
        else:
            raise ValidationError("기본 색상 또는 사진 한 개를 선택하세요.")
        with transaction.atomic():
            target = get_object_or_404(get_user_model().objects.select_for_update(), pk=pk)
            if request.user.pk != pk and not can_manage_account(request.user, target):
                raise PermissionDenied()
            avatar, _ = ProfileAvatar.objects.update_or_create(user=target, defaults={"preset": preset, "photo": photo})
            record_activity(request, "update", "프로필 사진 변경", "account", pk, after={"avatar": preset or "photo"})
        return Response({"avatar": avatar.value})
