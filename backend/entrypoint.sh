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
