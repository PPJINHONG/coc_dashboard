"""Check whether pending migrations can run without removing or rewriting existing data."""

import os

from django.db import connection, migrations
from django.db.migrations.executor import MigrationExecutor

SAFE_OPERATIONS = (
    migrations.AddConstraint,
    migrations.AddField,
    migrations.AddIndex,
    migrations.AlterModelManagers,
    migrations.AlterModelOptions,
    migrations.AlterModelTableComment,
    migrations.CreateModel,
    migrations.RemoveConstraint,
    migrations.RemoveIndex,
    migrations.RenameField,
    migrations.RenameIndex,
    migrations.RenameModel,
)


def needs_review(operation):
    # Unknown operations and custom SQL/Python require review. An added populated
    # generated field can also execute custom SQL against existing rows.
    return type(operation) not in SAFE_OPERATIONS or (
        isinstance(operation, migrations.AddField)
        and getattr(operation.field, "generated", False)
    )


def check_deploy_migrations():
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), extract(epoch FROM pg_postmaster_start_time())")
        database, started = cursor.fetchone()
    if database != os.environ["EXPECTED_DEPLOY_DB"] or str(started) != os.environ["EXPECTED_DEPLOY_DB_STARTED"]:
        raise SystemExit("운영 DB 컨테이너와 새 백엔드가 서로 다른 DB를 사용합니다.")

    executor = MigrationExecutor(connection)
    executor.loader.check_consistent_history(connection)
    if not executor.loader.applied_migrations:
        raise SystemExit("기존 마이그레이션 기록이 없습니다. 운영 DB를 확인하세요.")

    plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    risks = []
    for migration, backwards in plan:
        if backwards or not migration.atomic:
            risks.append(str(migration))
            continue
        risks.extend(f"{migration}: {operation.describe()}" for operation in migration.operations if needs_review(operation))

    if risks:
        raise SystemExit("데이터에 영향을 줄 수 있는 마이그레이션이 있습니다.\n- " + "\n- ".join(risks))
    print(f"운영 DB 확인 완료 · 자동 적용 가능한 마이그레이션 {len(plan)}개")


check_deploy_migrations()
