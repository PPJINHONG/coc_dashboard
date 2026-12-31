# COC Dashboard · 1인 개발

- 요청한 기능의 코드와 기존 변경부터 확인한다. 필요한 문서만 읽고 기존 패턴으로 직접 구현·검증한다. [기능별 경로](docs/02-development/structure.md)
- 기존 작업을 보존한다. 브랜치 전환, 스테이징, 커밋, 푸시, 병합, EC2 배포는 각각 요청받을 때만 한다.
- 화면은 [기본 규칙](.codex/design-system.md)과 [GitHub 상세 규칙](.codex/design-system.github.md)을 따른다. 별도 요청 전까지 모바일 디자인은 유지한다. 이전 디자인 문서와 참고 자료도 삭제 요청 전까지 보존한다.
- DB 구조는 새 Django 마이그레이션으로 변경한다. 데이터 삭제·이전은 먼저 확인받고 실행 전 `.artifacts/backups/`에 백업한다. `.env`와 DB·첨부파일 볼륨을 보존한다. `down -v` 금지.

## 반영과 확인

- 문서만 바꾸면 링크와 경로만 확인한다. 앱 코드·실행 설정은 직접 로컬에 반영한다. 재빌드·재생성이 필요하면 `docker compose down && docker compose up --build -d`를 실행한다.
- `docker compose ps`와 변경한 화면·API를 확인한다. 서버 변경 시 `docker compose exec backend pytest`를 실행한다. 확인하지 못한 부분은 명시한다.
- 서비스 설정은 `compose.yaml`과 `compose.prod.yaml`에 함께 반영하고 각각 `config --quiet`로 검사한다. 별도 검증 환경은 프로젝트 이름·볼륨·포트를 모두 분리한다.
