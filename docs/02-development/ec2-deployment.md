# EC2 배포

[문서 목록](../README.md) · [설정값 관리](configuration.md)

**EC2는 운영 전용 `compose.prod.yaml`로 실행합니다.** 로컬은 `compose.yaml`을 씁니다. `.env`는 로컬과 EC2가 같습니다. DB·첨부파일은 EC2의 `/srv_db`에 저장되고, 배포할 때는 코드만 바꿉니다.

| 위치 | 내용 | 배포 때 |
| --- | --- | --- |
| `/srv/coc-dashboard/app` | Git에서 받은 코드와 `.env` | `git pull`로 갱신 |
| `/srv_db/postgres` | 운영 DB 파일 | 그대로 유지 |
| `/srv_db/media` | 게시판 첨부파일 | 그대로 유지 |

## 평소 배포

첫 설치가 끝난 EC2에서 `ec2-user`로 실행합니다. 이 계정에 운영 체크아웃과 `.env`를 읽을 권한, `.artifacts/backups/`에 쓸 권한, Docker 및 Git 저장소 접근 권한이 있어야 합니다.

```bash
cd /srv/coc-dashboard/app
bash scripts/deploy-ec2.sh
```

스크립트를 처음 받아 실행할 때는 운영 체크아웃의 `main`을 `git pull --ff-only origin main`으로 한 번 갱신합니다. 이후 스크립트가 `origin/main`과 같은 커밋으로 전진시키고 운영 Compose 파일을 검사합니다.

- 현재 실행 중인 DB와 백엔드의 바인드 마운트가 `/srv_db/postgres`, `/srv_db/media`와 일치하는지 검사하고, 해당 경로를 그대로 사용합니다. 배포할 때 DB 컨테이너나 저장소를 재생성하지 않습니다.
- 새 이미지를 빌드한 뒤 새 백엔드에서 마이그레이션을 확인합니다. 필드·테이블 삭제, 타입 변경, 커스텀 SQL·Python 등 기존 데이터에 영향을 줄 수 있는 작업이 대기 중이면 백엔드를 중단하기 전에 배포를 멈춥니다. 이 경우 마이그레이션을 검토하고 필요한 데이터 보존 방법과 운영 스냅샷을 정한 뒤 별도로 처리합니다.
- 백업을 만드는 동안 백엔드 요청이 잠시 중단됩니다. PostgreSQL 덤프와 첨부파일 아카이브를 `.artifacts/backups/`의 배포별 폴더에 저장하고 읽기 검사를 통과하면 `COMPLETE` 파일을 남깁니다. 백업 중 실패하면 기존 백엔드를 다시 시작합니다.
- 백업 완료 후 백엔드와 프런트엔드를 차례로 교체합니다. 두 컨테이너가 이번에 빌드한 이미지로 실행 중이고, 운영 도메인의 HTML과 시작 JavaScript가 새 프런트엔드 이미지와 일치해야 `배포 완료`를 표시합니다. 운영 도메인이 바뀌면 실행 시 `DEPLOY_PUBLIC_URL`에 새 HTTPS 주소를 지정합니다.
- 배포 이후 실패 시 백업을 자동으로 덮어쓰지 않습니다. 배포 로그와 서비스 상태를 확인한 뒤 필요한 복구 절차를 선택합니다.
- 같은 서버의 백업은 디스크 자체가 손실될 때 함께 영향을 받을 수 있습니다. 운영 데이터는 별도 EBS 스냅샷이나 외부 백업으로도 보관합니다.

상태와 로그는 `docker compose -f compose.prod.yaml ps`와 `docker compose -f compose.prod.yaml logs --tail=100 backend`로 확인합니다.

## 관리자 계정

backend가 켜질 때 `admin` 계정이 없으면 `admin` / `admin` 관리자 계정을 만듭니다. 이미 있으면 비밀번호를 포함해 아무것도 바꾸지 않습니다. 관리자만 `@` 없는 아이디를 쓰고, 다른 계정은 이메일 아이디를 사용합니다.

## 한 번만: Docker 볼륨의 데이터를 `/srv_db`로 옮기기

지금 운영 데이터는 Docker 볼륨 `coc-dashboard_postgres_data`에 있고, `compose.yaml`(`-f` 없음)로 실행 중입니다. 아래 순서로 한 번만 `/srv_db`로 옮깁니다. 이 작업 없이 `compose.prod.yaml`로 `up` 하면 `/srv_db/postgres`가 비어 있어 **빈 DB로 시작합니다.**

**문서의 ```` ``` ```` 줄은 복사하지 말고 명령 줄만 한 줄씩 붙여 넣습니다.** 오류가 나면 다음으로 넘어가지 않습니다.

### 1. 스냅샷

AWS 콘솔에서 EC2 스냅샷을 만듭니다. `/srv_db`가 별도 EBS라면 그 볼륨도 스냅샷 대상에 포함합니다.

### 2. 현재 데이터와 서버 상태 확인

```bash
cd /srv/coc-dashboard/app
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select username, is_staff from auth_user;" -c "select count(*) from ops_regions;"'
df -h /srv_db
getenforce
```

- 계정 목록에 기존 사용자가 있고 리전 개수가 0보다 커야 합니다. 아니라면 멈추고 먼저 확인합니다.
- `df -h /srv_db`는 `/srv_db`가 어느 디스크에 있는지 보여 줍니다. 별도 EBS를 붙였다면 재부팅 후에도 자동으로 연결되도록 `/etc/fstab`에 등록되어 있어야 합니다.
- `getenforce`가 `Enforcing`이면 멈춥니다. 컨테이너가 `/srv_db`에 접근하지 못할 수 있습니다. `Permissive`나 `Disabled`면 그대로 진행합니다.

### 3. 기존 실행 종료, 새 코드, 폴더 준비

기존 실행은 `compose.yaml`로 띄운 것이므로 이번 한 번만 `-f` 없이 종료합니다.

```bash
docker compose down
git pull --ff-only origin main
sudo mkdir -p /srv_db/postgres /srv_db/media
docker compose -f compose.prod.yaml config | grep srv_db
docker compose -f compose.prod.yaml build
```

`grep` 결과에 `source: /srv_db/postgres`와 `source: /srv_db/media`가 나와야 합니다.

### 4. 복사

```bash
docker compose -f compose.prod.yaml run --rm --no-deps -v coc-dashboard_postgres_data:/from:ro --entrypoint sh db -c 'test -z "$(ls -A /var/lib/postgresql/data)" && cp -a /from/. /var/lib/postgresql/data/ && echo DB_COPY_OK'
docker compose -f compose.prod.yaml run --rm --no-deps -v coc-dashboard_media_data:/from:ro --entrypoint sh backend -c 'test -z "$(ls -A /app/media)" && cp -a /from/. /app/media/ && echo MEDIA_COPY_OK'
```

각각 `DB_COPY_OK`, `MEDIA_COPY_OK`가 **화면에 나와야** 다음으로 진행합니다. 대상 폴더가 비어 있지 않으면 복사하지 않고 실패합니다. 원본 Docker 볼륨은 읽기 전용으로 연결하므로 바뀌지 않습니다.

### 5. 실행과 확인

```bash
docker compose -f compose.prod.yaml up -d --wait --wait-timeout 180
docker compose -f compose.prod.yaml ps
docker inspect "$(docker compose -f compose.prod.yaml ps -q db)" --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
docker compose -f compose.prod.yaml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select username, is_staff from auth_user;" -c "select count(*) from ops_regions;"'
```

- `docker inspect` 결과에 `/srv_db/postgres -> /var/lib/postgresql/data`가 나와야 합니다.
- 계정 목록과 리전 개수가 2단계 결과와 같아야 합니다.
- 브라우저에서 운영 도메인(`https://coc-portal.solomontech-cloud.kr`)으로 로그인해 데이터를 확인합니다.

### 6. 정리 (며칠 운영 후)

문제가 없으면 예전 저장 위치를 지웁니다. 지우기 전에 스냅샷이 있는지 한 번 더 확인합니다.

```bash
docker volume rm coc-dashboard_postgres_data coc-dashboard_media_data
sudo rm -rf /srv/coc-dashboard/data /srv/coc-dashboard/backups
```

`/srv/coc-dashboard/app`과 `/srv_db`는 지우지 않습니다.

## 서버를 새로 만들 때

초기 설치는 재배포 스크립트와 별개입니다. 코드를 받고 운영 `.env`를 준비한 뒤, 운영 디스크를 연결하고 아래 명령을 실행합니다.

```bash
sudo mkdir -p /srv_db/postgres /srv_db/media
docker compose -f compose.prod.yaml up --build -d --wait backend
docker compose -f compose.prod.yaml exec backend python manage.py changepassword admin
docker compose -f compose.prod.yaml up --build -d --wait
```

`/srv_db/postgres`가 비어 있으면 처음 실행할 때 빈 DB와 `admin` 계정이 만들어집니다. 기존 데이터를 쓰려면 스냅샷에서 `/srv_db`를 복원합니다.
