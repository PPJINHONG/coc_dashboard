import re

from django.http import JsonResponse

from .roles import is_report_reader
from .security import FORCE_CHANGE_MESSAGE, must_change_password


class ForcePasswordChangeMiddleware:
    ALLOWED_PATHS = {
        "/api/app-config/",
        "/api/auth/csrf/",
        "/api/auth/login/",
        "/api/auth/logout/",
        "/api/auth/password/",
        "/api/me/",
    }

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if (
            request.path.startswith("/api/")
            and request.path not in self.ALLOWED_PATHS
            and must_change_password(request.user)
        ):
            return JsonResponse({"detail": FORCE_CHANGE_MESSAGE}, status=403)
        return self.get_response(request)


class ReportReaderMiddleware:
    REPORT_PATHS = {
        "/api/operations/bootstrap/",
        "/api/operations/current/",
        "/api/operations/regional_handovers/",
        "/api/operations/regional_handovers/work-progress/report/",
    }
    REPORT_IMAGE_PATH = re.compile(r"/api/operations/regional_handovers/work-progress/images/[1-9]\d{0,18}/")
    ACCOUNT_PATHS = ForcePasswordChangeMiddleware.ALLOWED_PATHS

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        allowed = path in self.ACCOUNT_PATHS or (
            request.method in ("GET", "HEAD", "OPTIONS")
            and (path in self.REPORT_PATHS or self.REPORT_IMAGE_PATH.fullmatch(path))
        )
        if path.startswith("/api/") and not allowed and is_report_reader(request.user):
            return JsonResponse({"detail": "옵저버는 리포트만 조회할 수 있습니다."}, status=403)
        return self.get_response(request)
