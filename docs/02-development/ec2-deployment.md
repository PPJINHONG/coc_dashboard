# EC2 운영 배포

명시적으로 배포를 요청한 경우에만 실행합니다. 기존 운영 서버의 `ec2-user` 계정, 변경 사항 없는 `main`, 운영 `.env`, 실행 중인 DB와 백엔드가 필요합니다.

```sh
cd /srv/coc-dashboard/app
bash scripts/deploy-ec2.sh
docker compose -p coc-dashboard-prod -f compose.prod.yaml ps
```

[배포 스크립트](../../scripts/deploy-ec2.sh)는 `origin/main`으로 갱신하고 마이그레이션을 점검한 뒤 DB와 첨부파일을 백업하고 서비스를 반영합니다.

- 운영 데이터는 `/srv_db/postgres`와 `/srv_db/media`에 있습니다.
- 실패 시 출력된 백업 경로의 `COMPLETE`, `postgres.dump`, `media.tar.gz`와 서비스 로그를 확인합니다. 복원이나 데이터 교체는 별도 확인 후 진행합니다.
