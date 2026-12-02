# COC Dashboard

- 혼자 개발하는 프로젝트다. 요청한 기능의 코드부터 열어 기존 패턴대로 수정하고, 바뀐 동작을 확인한다.
- 기존 작업을 보존한다. 브랜치 전환·스테이징·커밋·푸시·병합은 요청받을 때만 한다.
- 기능 코드는 `frontend/src/features/<기능>/`과 `backend/features/<기능>/`에 둔다. 새 기능은 [폴더 구조](docs/02-development/structure.md), 화면 수정은 [데스크톱 디자인 규칙](.codex/design-system.md)을 따른다.
- DB 구조는 새 Django 마이그레이션으로 변경한다. 데이터 삭제·이전은 먼저 확인하고 실행 전 `.artifacts/backups/`에 백업한다.

## 로컬 Docker

- 앱 코드·실행 설정을 바꾸면 직접 반영한다. 이미지 재빌드나 컨테이너 재생성이 필요하면 `docker compose down` 후 `docker compose up --build -d`를 실행한다. 문서만 바꾸면 Docker 단계는 건너뛴다.
- 반영 후 `docker compose ps`와 변경한 API·화면을 확인한다. 서버 코드를 바꿨으면 `docker compose exec backend pytest`를 실행한다.
- `.env`와 DB·첨부파일 볼륨을 보존한다. `down -v`는 금지한다. 별도 검증 스택은 프로젝트 이름·볼륨·포트를 모두 분리한다.
- 서비스 설정 변경은 `compose.yaml`과 `compose.prod.yaml`에 함께 반영하고 `docker compose config --quiet`로 검사한다. EC2 배포는 요청받을 때만 한다.
