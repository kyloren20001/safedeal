#!/bin/sh
set -e

echo "Entry point: waiting for DB at ${DB_HOST:-db}:${DB_PORT:-5432}..."

# попробуем подключиться через Python (asyncpg или psycopg2), 120 попыток по 1s
python - <<'PY'
import os, time, sys
import asyncio

DB_USER = os.getenv("DB_USER")
DB_PASS = os.getenv("DB_PASSWORD")
DB_HOST = os.getenv("DB_HOST", "db")
DB_PORT = os.getenv("DB_PORT", "5432")
DB_NAME = os.getenv("DB_NAME")
DATABASE_URL = os.getenv("DATABASE_URL") or f"postgresql://{DB_USER}:{DB_PASS}@{DB_HOST}:{DB_PORT}/{DB_NAME}"

max_tries = 120
for i in range(1, max_tries+1):
    try:
        # Попытка asyncpg
        try:
            import asyncpg
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            conn = loop.run_until_complete(asyncpg.connect(DATABASE_URL))
            loop.run_until_complete(conn.close())
            print("DB is ready (asyncpg)")
            break
        except Exception as e_async:
            # Попытка через psycopg2
            try:
                import psycopg2
                conn = psycopg2.connect(
                    dbname=DB_NAME, user=DB_USER, password=DB_PASS, host=DB_HOST, port=DB_PORT
                )
                conn.close()
                print("DB is ready (psycopg2)")
                break
            except Exception as e_sync:
                # neither worked
                if i == 1:
                    print("First attempt errors:", e_async, e_sync)
                # continue retrying
                pass
    except Exception as e:
        if i == 1:
            print("unexpected:", e)
    print(f"DB not ready, try {i}/{max_tries}...") 
    time.sleep(1)
else:
    print("Postgres did not become ready after timeout", file=sys.stderr)
    sys.exit(1)

PY

echo "Postgres is ready — checking alembic migration state"
set +e
python - <<'PY'
import os
import sys
import asyncio
from logging import getLogger
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import Settings

logger = getLogger(__name__)
settings = Settings()
DATABASE_URL = settings.DATABASE_URL
if not DATABASE_URL:
    print("DATABASE_URL is not configured", file=sys.stderr)
    sys.exit(4)

async def check_revision():
    engine = create_async_engine(DATABASE_URL)
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT to_regclass('public.alembic_version')"))
        if result.scalar() is None:
            return 0

        result = await conn.execute(text('SELECT version_num FROM alembic_version'))
        version = result.scalar()
        versions_dir = '/app/alembic/versions'
        try:
            known = {os.path.splitext(f)[0] for f in os.listdir(versions_dir) if f.endswith('.py')}
        except FileNotFoundError:
            print(f'Migration directory not found: {versions_dir}', file=sys.stderr)
            return 4

        if version in known:
            return 0

        result = await conn.execute(text("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name != 'alembic_version'"))
        other_tables = result.scalar() or 0
        if other_tables == 0:
            print(f"Unknown alembic version {version!r} in an otherwise empty database. Will stamp head.")
            return 3
        print(f"Unknown alembic version {version!r} and existing schema detected; cannot migrate automatically.")
        return 4

asyncio.run(check_revision())
PY
status=$?
set -e
if [ "$status" -eq 3 ]; then
  echo "Detected stale alembic version record; stamping database to current head"
  if command -v alembic >/dev/null 2>&1; then
    alembic -c /app/alembic.ini stamp head || {
      echo "Alembic stamp failed"
      exit 1
    }
  else
    python -m alembic -c /app/alembic.ini stamp head || {
      echo "Alembic (python -m) stamp failed"
      exit 1
    }
  fi
elif [ "$status" -eq 4 ]; then
  echo "Alembic revision mismatch cannot be resolved automatically" >&2
  exit 1
fi

echo "Postgres is ready — running alembic migrations"
# use alembic from PATH; if alembic not in /usr/local/bin, use `python -m alembic`
if command -v alembic >/dev/null 2>&1; then
  alembic -c /app/alembic.ini upgrade head || {
    echo "Alembic upgrade failed"
    exit 1
  }
else
  python -m alembic -c /app/alembic.ini upgrade head || {
    echo "Alembic (python -m) upgrade failed"
    exit 1
  }
fi

echo "Starting app"
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
