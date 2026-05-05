# backend/alembic/env.py
import asyncio
import os
import sys
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import create_async_engine

# путь до корня проекта (одна папка выше alembic/)
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

# импортируем app, конфиг и Base
from app.config import Settings  # ваш Settings() должен читать из env
from app.base import Base
# импорт моделей, чтобы SQLAlchemy их зарегистрировал
import app.models.user
import app.models.news
import app.models.wallet
import app.models.deal
# Alembic Config object
config = context.config

# Logging from alembic.ini
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# target metadata — берем из Base, чтобы autogenerate работал
target_metadata = Base.metadata

# получаем DATABASE_URL из Settings (env)
settings = Settings()
DATABASE_URL = settings.DATABASE_URL  # ожидается format: postgresql+asyncpg://...

# При запуске alembic CLI полезно подставить url в config:
if DATABASE_URL:
    # Для CLI (offline) пробрасываем синхронный URL если используется asyncpg
    sync_url = DATABASE_URL.replace("+asyncpg", "")
    config.set_main_option("sqlalchemy.url", sync_url)


def run_migrations_offline():
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection):
    context.configure(connection=connection, target_metadata=target_metadata)

    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online():
    """Run migrations in 'online' mode with async engine."""
    # Подключаем async движок — но alembic будет вызывать sync do_run_migrations через run_sync
    connectable = create_async_engine(DATABASE_URL, poolclass=pool.NullPool)

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
