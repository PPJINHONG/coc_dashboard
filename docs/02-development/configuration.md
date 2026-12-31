# 환경 설정

루트 `.env`는 환경별로 보관합니다. 기존 DB를 쓸 때는 기존 접속값을 유지합니다. 새 환경은 아래 네 값을 직접 지정합니다.

- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` — DB 이름, 사용자, 비밀번호
- `DJANGO_SECRET_KEY` — Django 전용 비밀 키

| 선택 설정 | 용도 |
| --- | --- |
| `FRONTEND_BIND_ADDRESS`, `FRONTEND_PORT`, `POSTGRES_PORT` | 로컬 기본값은 127.0.0.1, 8080, 5433 |
| `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` | 허용 호스트명과 스킴을 포함한 요청 출처. 여러 값은 쉼표로 구분 |
| `DEVELOPMENT_AUTH_BYPASS` | 개발용 인증 우회. 기본값과 운영값은 `false` |
| `SLACK_REQUEST_WEBHOOK_URL` | 신규 요청 작업 알림용 비밀 URL. 비우면 신규 알림 비활성화 |
| `SLACK_REQUEST_DASHBOARD_URL` | 알림 링크의 기본 주소. 생략 시 로컬은 localhost:8080, EC2는 운영 도메인 |

알림이 켜지면 요청 생성 시 DB에 발송 대기 건을 기록하고 커밋 후 워커가 전송합니다. 로컬 테스트에는 별도 채널을 사용합니다. 확인은 `docker compose logs --tail=50 slack-worker`로 합니다.

서비스 설정 변경 후 두 파일을 검사합니다. 실제 비밀값은 문서나 로그에 남기지 않습니다.

```sh
docker compose config --quiet
docker compose -f compose.prod.yaml config --quiet
```
