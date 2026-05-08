# SafeDeal

SafeDeal — учебный fullstack-проект с фокусом на blockchain escrow-сделки.  
Платформа объединяет off-chain API (FastAPI + PostgreSQL + Redis) и on-chain логику (смарт-контракт `SafeDealEscrow.sol`) для безопасного проведения сделок между покупателем и продавцом.

## Что уже реализовано

- Регистрация и аутентификация пользователей (JWT, cookie, Redis-сессии).
- Привязка кошелька через challenge/подпись (`/wallet/challenge`, `/wallet/verify`).
- Работа со сделками escrow через API (`/deals`): создание, фондирование, release, refund.
- Хранение событий по сделкам и базовая on-chain интеграция.
- Миграции базы через Alembic.
- Frontend на React + Vite с отдельными страницами `Wallet` и `SafeDeal`.

## Архитектура

### Backend (`backend/`)

- `app/endpoints/auth.py` — логин, refresh, logout.
- `app/endpoints/register.py` — регистрация пользователя.
- `app/endpoints/wallet.py` — challenge/verify и список кошельков пользователя.
- `app/endpoints/deals.py` — CRUD/действия по escrow-сделкам.
- `app/onchain_listener.py` — подписка/обработка on-chain событий.
- `app/models/*` — SQLAlchemy-модели (`users`, `wallets`, `deals`, `deal_events`, ...).
- `alembic/` + `alembic.ini` — миграции схемы.

### Smart contract (`contracts/`)

- `SafeDealEscrow.sol` — контракт escrow-логики для жизненного цикла сделки.

### Frontend (`frontend/`)

- `src/pages/Wallet.jsx` — привязка кошелька MetaMask.
- `src/pages/Deals.jsx` — работа с SafeDeal-сделками.
- `src/api/*` — клиентские API-модули.

### Инфраструктура

- `docker-compose.yml` поднимает:
  - `safedeal_postgres`
  - `safedeal_redis`
  - `safedeal_backend`
  - `safedeal_frontend`

## Быстрый старт (Docker)

1) Создай `.env` в корне проекта на основе `backend/.env.example`.

2) Важно для запуска в Docker:
- `DB_HOST=db`
- `REDIS_HOST=redis`
2.5) Билд и Деплой сети блокчейна :

```bash
cd contracts/ && nvm use 22 && npm ci && npx hardhat compile && node scripts/copy-abi.cjs
```

```bash
npm ci && npx hardhat ignition deploy ./ignition/modules/SafeDealEscrow.js --network localhost
```
он выдаст адрес escrow, его стоит записать в .env:ESCROW_CONTRACT_ADDRESS 
и в .env:VITE_ESCROW_CONTRACT_ADDRESS
3) Запуск:

```bash
docker compose up --build
```

4) Проверка логов:

```bash
docker compose logs -f backend
docker compose logs -f db
docker compose logs -f redis
```

## Миграции Alembic (вручную)

Если нужно вручную настроить/применить миграции:

```bash
docker compose exec backend alembic -c /app/alembic.ini current
docker compose exec backend alembic -c /app/alembic.ini heads
docker compose exec backend alembic -c /app/alembic.ini upgrade head
```

Если БД в плохом локальном состоянии (dev-сценарий):

```bash
docker compose down -v
docker compose up --build
```

## Основные API-роуты

### Auth
- `POST /register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`

### Wallet
- `POST /wallet/challenge`
- `POST /wallet/verify`
- `GET /wallet/me`

### SafeDeal
- `POST /deals`
- `GET /deals`
- `GET /deals/{deal_id}`
- `POST /deals/{deal_id}/fund`
- `POST /deals/{deal_id}/release`
- `POST /deals/{deal_id}/refund`
- `GET /deals/{deal_id}/events`

## Blockchain-фокус проекта

SafeDeal проектируется как мост между:

- **Off-chain слоем** (учет пользователей, авторизация, бизнес-процессы, хранение истории в PostgreSQL),
- **On-chain слоем** (критические этапы escrow-сделки и проверяемость статуса через смарт-контракт).

Это позволяет:

- уменьшить доверие к централизованному серверу,
- сохранить UX веб-приложения,
- добавлять аудитируемые события сделок на уровне блокчейна.

## Что проверить после запуска

1) Регистрация нового пользователя.
2) Логин и наличие cookie.
3) Привязка MetaMask-кошелька на странице `Wallet`.
4) Создание и изменение статуса сделки на странице `SafeDeal`.
5) Корректное применение миграций (`alembic current`).
