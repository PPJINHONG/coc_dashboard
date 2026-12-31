#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf '배포 중단 · %s\n' "$*" >&2
  exit 1
}

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$repo_dir"
compose=(docker compose --project-name coc-dashboard-prod --env-file .env -f compose.prod.yaml)
backup_root="$repo_dir/.artifacts/backups"
backup_dir=""
backend_stopped=false
public_url="${DEPLOY_PUBLIC_URL:-https://coc-portal.solomontech-cloud.kr}"
public_url="${public_url%/}"

on_exit() {
  local status=$?
  if (( status == 0 )); then return; fi
  if [[ "$backend_stopped" == true ]]; then
    printf '백업 실패 · 기존 백엔드를 다시 시작합니다.\n' >&2
    "${compose[@]}" start backend || printf '기존 백엔드 시작 실패 · 서비스 상태를 확인하세요.\n' >&2
  fi
  if [[ -n "$backup_dir" ]]; then
    printf '백업 경로 · %s (완료 여부는 COMPLETE 파일 확인)\n' "$backup_dir" >&2
  fi
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

[[ "$(id -un)" == ec2-user ]] || fail "ec2-user 계정으로 실행하세요."
[[ -f .env ]] || fail "운영 .env가 없습니다."
command -v flock >/dev/null || fail "flock이 필요합니다."
command -v curl >/dev/null || fail "운영 도메인을 확인하려면 curl이 필요합니다."
[[ "$public_url" == https://* ]] || fail "DEPLOY_PUBLIC_URL에는 운영 사이트의 HTTPS 주소를 지정하세요."
mkdir -p "$backup_root"
exec 9>"$backup_root/deploy.lock"
flock -n 9 || fail "다른 배포가 진행 중입니다."

[[ "$(git branch --show-current)" == main ]] || fail "운영 체크아웃은 main 브랜치여야 합니다."
git diff --quiet && git diff --cached --quiet || fail "커밋되지 않은 추적 파일 변경이 있습니다."

running_container() {
  local container
  container="$("${compose[@]}" ps --status running -q "$1")"
  [[ -n "$container" ]] || fail "$1 컨테이너가 실행 중이어야 합니다. 초기 설치와 재배포를 구분하세요."
  printf '%s\n' "$container"
}

check_bind() {
  local mounted container_stat host_stat
  mounted="$(docker inspect --format "{{range .Mounts}}{{if and (eq .Type \"bind\") (eq .Destination \"$2\")}}{{.Source}}{{end}}{{end}}" "$1")"
  [[ -d "$3" && "$mounted" == "$3" ]] || fail "운영 저장 경로를 확인할 수 없습니다. $3"
  container_stat="$(docker exec "$1" stat -c '%d:%i' "$2")"
  host_stat="$(stat -c '%d:%i' "$3")"
  [[ "$container_stat" == "$host_stat" ]] ||
    fail "호스트와 컨테이너가 서로 다른 저장소를 사용하고 있습니다. $3"
}

check_image() {
  local running_image
  running_image="$(docker inspect --format '{{.Image}}' "$(running_container "$1")")"
  [[ "$running_image" == "$2" ]] || fail "$1 컨테이너가 이번에 빌드한 이미지를 사용하지 않습니다."
}

check_public_frontend() {
  local attempt page archive_hash
  local curl_options=(--fail --silent --show-error --compressed --proto '=https' --connect-timeout 5 --max-time 15)
  for attempt in {1..6}; do
    if page="$(curl "${curl_options[@]}" -H 'Cache-Control: no-cache' -- "$public_url/?deploy=$release")" &&
      [[ "$page" == "$expected_page" ]] &&
      archive_hash="$(curl "${curl_options[@]}" -- "$public_url$entry_asset" | sha256sum)" &&
      [[ "${archive_hash%% *}" == "$expected_bundle" ]]; then
      printf '운영 도메인의 HTML과 프런트엔드 번들 확인 완료 · %s\n' "$public_url"
      return
    fi
    if (( attempt < 6 )); then sleep 3; fi
  done
  fail "운영 도메인이 이번에 빌드한 프런트엔드를 내려주지 않습니다. ALB 대상과 응답을 확인하세요."
}

db_container="$(running_container db)"
backend_container="$(running_container backend)"
check_bind "$db_container" /var/lib/postgresql/data /srv_db/postgres
check_bind "$backend_container" /app/media /srv_db/media
old_backend_image="$(docker inspect --format '{{.Image}}' "$backend_container")"
database="$("${compose[@]}" exec -T db printenv POSTGRES_DB)"
[[ -n "$database" ]] || fail "실행 중인 DB의 이름을 확인할 수 없습니다."
db_started="$("${compose[@]}" exec -T db sh -ec '
  exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -c "SELECT extract(epoch FROM pg_postmaster_start_time())"
')"
[[ -n "$db_started" ]] || fail "실행 중인 PostgreSQL의 시작 시각을 확인할 수 없습니다."

git fetch origin main
git merge --ff-only FETCH_HEAD
[[ "$(git rev-parse HEAD)" == "$(git rev-parse FETCH_HEAD)" ]] || fail "체크아웃이 origin/main과 일치하지 않습니다."
release="$(git rev-parse HEAD)"
"${compose[@]}" config --quiet

# 새 Compose 정의의 저장 경로를 검사하고 서비스 이미지 태그를 읽습니다.
image_tags="$("${compose[@]}" config --format json | python3 -c '
import json, sys
config = json.load(sys.stdin)
services = config["services"]
for service, source, target in (
    ("db", "/srv_db/postgres", "/var/lib/postgresql/data"),
    ("backend", "/srv_db/media", "/app/media"),
):
    for mount in services[service].get("volumes", []):
        if mount.get("target") == target and mount.get("source") == source and mount.get("type") == "bind":
            break
    else:
        sys.exit(f"{service}의 운영 저장 경로가 변경되었습니다: {target}")
project = config["name"]
print(*(services[name].get("image", f"{project}-{name}") for name in ("backend", "frontend")))
')"
read -r backend_tag frontend_tag <<< "$image_tags"

"${compose[@]}" build backend frontend
backend_image="$(docker image inspect --format '{{.Id}}' "$backend_tag")"
frontend_image="$(docker image inspect --format '{{.Id}}' "$frontend_tag")"
expected_page="$(docker run --rm --network none --entrypoint cat "$frontend_image" /usr/share/nginx/html/index.html)"
[[ "$expected_page" =~ /assets/[a-zA-Z0-9._-]+\.js ]] ||
  fail "새 프런트엔드 이미지에서 시작 번들을 찾을 수 없습니다."
entry_asset="${BASH_REMATCH[0]}"
expected_bundle="$(docker run --rm --network none --entrypoint sha256sum "$frontend_image" "/usr/share/nginx/html$entry_asset")"
expected_bundle="${expected_bundle%% *}"

"${compose[@]}" run --rm --no-deps -T \
  -e "EXPECTED_DEPLOY_DB=$database" -e "EXPECTED_DEPLOY_DB_STARTED=$db_started" \
  -e "PGOPTIONS=-c default_transaction_read_only=on" --entrypoint python backend \
  manage.py shell < scripts/check-deploy-migrations.py

backup_dir="$(mktemp -d "$backup_root/$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)-XXXXXX")"
check_bind "$db_container" /var/lib/postgresql/data /srv_db/postgres
check_bind "$backend_container" /app/media /srv_db/media
printf 'DB와 첨부파일을 백업합니다. 작업 중 백엔드 요청은 잠시 중단됩니다.\n'
backend_stopped=true
"${compose[@]}" stop backend
"${compose[@]}" exec -T db sh -ec 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup_dir/postgres.dump"
"${compose[@]}" exec -T db pg_restore --exit-on-error --file=/dev/null < "$backup_dir/postgres.dump"
docker run --rm --network none \
  --mount type=bind,source=/srv_db/media,target=/media,readonly \
  --entrypoint tar "$old_backend_image" -C /media -czf - . > "$backup_dir/media.tar.gz"
tar -tzf "$backup_dir/media.tar.gz" >/dev/null
touch "$backup_dir/COMPLETE"
printf '백업 완료 · %s\n' "$backup_dir"

# 이 시점부터 Compose가 컨테이너를 교체하므로 이전 버전을 자동 재시작하지 않습니다.
backend_stopped=false
"${compose[@]}" up -d --no-deps --wait --wait-timeout 180 backend || fail "백엔드를 반영하지 못했습니다."
check_image backend "$backend_image"
"${compose[@]}" up -d --no-deps --wait --wait-timeout 180 slack-worker || fail "Slack 알림 워커를 반영하지 못했습니다."
check_image slack-worker "$backend_image"
"${compose[@]}" up -d --no-deps --wait --wait-timeout 180 resource-month-worker || fail "인프라 월별 복사 워커를 반영하지 못했습니다."
check_image resource-month-worker "$backend_image"
"${compose[@]}" up -d --no-deps --wait --wait-timeout 180 frontend || fail "프런트엔드를 반영하지 못했습니다."
check_image frontend "$frontend_image"

[[ "$(running_container db)" == "$db_container" ]] || fail "배포 중 DB 컨테이너가 변경되었습니다."
check_bind "$(running_container backend)" /app/media /srv_db/media
"${compose[@]}" exec -T frontend wget -qO- http://127.0.0.1/api/auth/csrf/ >/dev/null
check_public_frontend
"${compose[@]}" ps
printf '배포 완료 · %s\n' "${release:0:7}"
