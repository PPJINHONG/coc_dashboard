"""Check whether pending migrations can run without removing or rewriting existing data."""

import hashlib
import inspect
import os
from pathlib import Path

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

# Any change to a reviewed file requires another review.
REVIEWED_MIGRATIONS = {
    # Reads existing requests and change logs. Inserts only into the new ticket-number table.
    "regional_requests.0007_number_existing_requests": "5cd4101207e3f603a9f7dc2767fdd07c0c0fb35b163f141d81e32da29cbaf121",
    # Only changes the display label of the existing priority choice. No SQL is generated.
    "regional_handovers.0009_regionalhandover_priority_label": "b0ac53dabeaccecc0900e72f7ed90bfccf770f6f1c2c4882c4e3c9b07ade4e97",
    # Widens varchar(2) to varchar(6) and extends the existing check constraint.
    "regional_notices.0005_regionalnotice_common_country": "b1ead9f36d222bae66dfdb6dec52034cf00ff98083a9bb35a962e26354416b5d",
    "resources.0006_resource_options": "d79427deb12efb3da191a82b1651d28315ab4d4586ae66c5d5bcfbc3e1b9f64b",
    "resources.0007_initialize_resource_options": "9fee2657530f27b9d6f5af87f58907e2a53e0015f13fd420fdcfd9d1c47eeede",
}


def matches_reviewed_migration(migration):
    expected_hash = REVIEWED_MIGRATIONS.get(str(migration))
    if expected_hash is None:
        return False
    source = Path(inspect.getfile(type(migration))).read_bytes()
    return hashlib.sha256(source).hexdigest() == expected_hash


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
        if matches_reviewed_migration(migration):
            continue
        risks.extend(f"{migration}: {operation.describe()}" for operation in migration.operations if needs_review(operation))

    if risks:
        raise SystemExit("데이터에 영향을 줄 수 있는 마이그레이션이 있습니다.\n- " + "\n- ".join(risks))
    print(f"운영 DB 확인 완료 · 자동 적용 가능한 마이그레이션 {len(plan)}개")


check_deploy_migrations()
