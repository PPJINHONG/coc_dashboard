# API 찾기

[Swagger](http://localhost:8080/api/docs/) · [OpenAPI](http://localhost:8080/api/schema/) · [URL 등록 코드](../../backend/config/urls.py)

모든 경로는 `/api/` 기준입니다. 요청·응답 형식은 해당 뷰와 직렬화 코드를 확인합니다.

| 용도 | 경로 |
| --- | --- |
| 세션 인증 | `auth/csrf/`, `auth/login/`, `me/`, `auth/logout/` |
| 본인 이메일·비밀번호 변경 | `PATCH profile/email/`, `POST auth/password/` |
| 프로필 사진 | `GET members/<id>/avatar/`, `PUT members/<id>/avatar/` (본인 또는 관리자) |
| 회원정보 관리 | `members/`, `members/<id>/`, `members/<id>/reset-password/` (관리자 전용) |
| 초기 데이터·월별 현황 | `operations/bootstrap/`, `operations/current/?month=2026-12` |
| 요청 작업·공지 | `operations/regional_requests/`, `operations/regional_notices/` |
| 장애·추진 현황 | `operations/regional_handovers/`, 그 아래 `work-progress/` |
| 변경 이력·탭 설정 | `operations/logs/`, `navigation/preferences/` |
| 초대·원본 테이블 | `invites/`, `db-admin/` |

공통 요청 처리는 `frontend/src/shared/api/`, 기능별 경로는 `backend/features/<기능>/urls.py`와 `admin_urls.py`에서 확인합니다.
