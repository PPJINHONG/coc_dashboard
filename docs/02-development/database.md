# DB 조회와 구조 변경

관리 → DB 관리에서 허용된 테이블의 데이터와 구조를 읽기 전용으로 확인합니다. 로컬 PostgreSQL 기본 주소는 `127.0.0.1:5433`입니다.

- 로컬 볼륨은 `coc-dashboard_postgres_data`와 `coc-dashboard_media_data`입니다. 데이터 삭제·이전 전에는 확인을 받고 DB와 첨부파일을 `.artifacts/backups/`에 백업합니다.
- `db/init/`은 빈 DB 초기화용입니다. 기존 SQL과 적용된 마이그레이션을 유지하고 해당 Django 앱에 새 마이그레이션을 추가합니다.
- 로컬 DB와 백엔드 이미지가 준비된 상태에서 아래 예시의 `staff`를 대상 앱 레이블로 바꿉니다.

```sh
docker compose run --rm --no-deps -v "$PWD/backend:/app" --entrypoint python backend manage.py makemigrations staff
```

생성된 파일을 확인하고 [로컬 재빌드](../../README.md)를 실행합니다. 백엔드 시작 시 `backend/entrypoint.sh`가 마이그레이션을 적용합니다. `docker compose exec backend python manage.py showmigrations`로 확인합니다.

## 인프라 자원 월별 복사

`resource-month-worker`는 시작할 때와 매월 1일 한국 시간 자정에 이번 달 자원 목록을 확인합니다. 이번 달 운영 데이터 조회가 먼저 들어와도 같은 처리를 실행합니다. 두 경로 모두 운영 데이터 잠금을 사용하며 `infra_resource_month_starts`에 처리한 달을 기록합니다.

- 이번 달에 자원 행이나 자원 변경 이력이 있으면 그대로 둡니다. 초기화한 뒤 모든 행을 삭제해도 다시 복사하지 않습니다.
- 직전 달의 리전, 서비스, Host, VM, Compute Rack, Storage Rack을 새 행으로 복사합니다. 새 행의 비고는 `전월 데이터입니다.`로 통일하고 원본은 유지합니다.
- 직전 달이 비어 있으면 이번 달도 빈 목록으로 시작합니다. 과거·미래 월을 조회해도 해당 월에 데이터를 만들지 않습니다.
