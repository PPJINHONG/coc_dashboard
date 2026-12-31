# COC Dashboard

인프라 자원, 운영 인력, 요청 작업, 작업 공지, 운영 상황을 관리하고 월간 리포트를 만드는 1인 개발 프로젝트입니다.

## 로컬 실행

Docker를 실행하고 루트의 [`.env` 설정](docs/02-development/configuration.md)을 확인합니다. 기존 파일은 유지합니다.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

[대시보드](http://localhost:8080) · [API 문서](http://localhost:8080/api/docs/)

새 DB에서는 첫 실행 시 기본 관리자 계정이 생성됩니다. 외부 공개 전에 `docker compose exec backend python manage.py changepassword admin`으로 비밀번호를 변경합니다.

## 수정 후 확인

- 코드·설정 반영은 `docker compose down && docker compose up --build -d` 후 `docker compose ps`로 확인합니다. DB와 첨부파일을 보존하려면 **`down -v`를 사용하지 않습니다.**
- 변경한 화면과 API를 확인합니다. 서버 변경 시 `docker compose exec backend pytest`를 실행합니다.
- 오류가 나면 `docker compose logs --tail=80 frontend backend slack-worker resource-month-worker db`로 확인합니다.

[기능별 코드 위치](docs/02-development/structure.md) · [문서 목록](docs/README.md) · [Codex 작업 기준](AGENTS.md)
