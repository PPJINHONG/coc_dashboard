# 화면이 열리는 순서

1. Nginx가 React 화면을 제공하고 `/api/` 요청을 Django로 전달합니다.
2. `frontend/src/app/App.tsx`와 `frontend/src/shared/auth/`에서 로그인 상태를 확인합니다.
3. `AppShell.tsx`가 권한·탭 설정과 기준 월에 맞춰 초기 데이터와 월별 현황을 조회합니다.
4. 선택한 기능이 [추가 API](../02-development/api.md)를 호출합니다. 서버는 권한과 입력을 검사한 뒤 PostgreSQL에 저장합니다.
5. 요청 작업의 Slack 알림은 별도 워커가 처리합니다. [설정과 로그](../02-development/configuration.md)
