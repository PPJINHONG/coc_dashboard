# 기능별 코드 위치

화면은 `frontend/src/features/`, 서버는 `backend/features/` 기준입니다. 아래 표에서 `backend/`로 시작하는 경로는 프로젝트 루트 기준입니다.

| 화면 | 프런트엔드 | 서버 |
| --- | --- | --- |
| 리포트 · 구 리포트 | `new_report`, `report` | `backend/reporting`, 기능별 조회 |
| 인프라 자원 · 운영 인력 | `resources`, `staff` | 같은 이름의 앱 |
| 요청 작업 · 작업 공지 | `regional_requests`, `regional_notices` | 같은 이름의 앱 |
| 장애 · 주요 업무 추진 현황 | `regional_handovers` | `regional_handovers` |
| 수행 내역 현황 | `work_results` | `work_results` |
| 변경 이력 · 회원정보 · DB 관리 | `logs`, `members`, `database` | `backend/reporting`, `members`, `backend/database_admin` |

- 공통 화면은 `frontend/src/app/`에 있습니다. 메뉴·기준 월은 `AppShell.tsx`, 초대는 `InviteDialog.tsx`, 탭 설정은 `TabPreferences.tsx`에서 시작합니다.
- 공통 UI·API는 `frontend/src/shared/`, 인증은 `backend/core/`, 초대는 `backend/invites/`에 있습니다.
- 새 화면은 폴더명과 같은 ID로 `feature.tsx`를 내보내면 `registry.ts`가 수집합니다. 서버는 `apps.py`가 있는 기능 폴더를 발견하고 `backend/config/urls.py`가 URL을 연결합니다.
- 데스크톱은 [기본 디자인](../../.codex/design-system.md)과 [상세 규격](../../.codex/design-system.github.md)을 따릅니다. 기능별 스타일은 해당 폴더에 둡니다.
