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

- `src/pages/Wallet.jsx` — привязка кошелька через MetaMask или dev private key Hardhat.
- `src/pages/Deals.jsx` — работа с SafeDeal-сделками.
- `src/api/*` — клиентские API-модули.

### Инфраструктура

- `docker-compose.yml` поднимает:
  - `safedeal_postgres`
  - `safedeal_redis`
  - `safedeal_backend`
  - `safedeal_frontend`
  - `safedeal_chain`
  - `safedeal_contracts_init`

## Как устроен escrow-контракт

В проекте используется один deployed contract address для всего `SafeDealEscrow`.
Новая сделка не получает новый адрес контракта: контракт хранит много сделок внутри `mapping(uint256 => Deal) public deals`.

- `ESCROW_CONTRACT_ADDRESS` / `VITE_ESCROW_CONTRACT_ADDRESS` — общий адрес контракта.
- `contract_deal_id` — id конкретной сделки внутри смарт-контракта.
- `deals.id` в PostgreSQL — локальный id записи в backend.

## Быстрый старт (Docker)

### Предварительные требования

- Должен быть запущен Docker Engine (например, через Docker Desktop).
- Должна быть доступна команда `docker compose` (Compose v2). Проверь:
  - `docker compose version`

1. Создай `.env` в корне проекта на основе `.env.example` (или `backend/.env.example`, это заглушка-ссылка на корневой файл).

2. Важно для запуска в Docker:
- `DB_HOST=db`
- `REDIS_HOST=redis`

3. Контракт/сеть:
- При запуске через Docker (`docker compose up --build`) контейнеры `chain` и `contracts-init` поднимаются автоматически.
- Для работы фронта через MetaMask сеть доступна на хосте `http://localhost:8545` (порт проброшен из контейнера).

Вариант A — полностью локально (без Docker для блокчейна, если хочется руками):
1. В одном терминале подними Hardhat node (он слушает `http://localhost:8545`):
```bash
cd contracts/ && nvm use 22 && npm ci && npx hardhat node
```
2. Во втором терминале скомпилируй контракт и скопируй ABI:
```bash
cd contracts/ && nvm use 22 && npx hardhat compile && node scripts/copy-abi.cjs
```
3. Задеплой контракт (он подключается к `localhost:8545`, поэтому node должен быть запущен):
```bash
cd contracts/ && nvm use 22 && npx hardhat ignition deploy ./ignition/modules/SafeDealEscrow.js --network localhost
```

Деплой выдаст адрес escrow — запиши в `.env`:
- `ESCROW_CONTRACT_ADDRESS=...` (используется фронтом в Docker)
- `VITE_ESCROW_CONTRACT_ADDRESS=...` (если запускаешь фронт вне Docker)

4. Запуск:

```bash
docker compose up --build
```

Если у тебя Docker Compose v1, команда будет такой:
```bash
docker-compose up --build
```

5. Проверка логов:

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

## Локальная проверка без MetaMask

Если в браузере нет MetaMask, страница `Wallet` поддерживает dev-режим для Hardhat:

1. Открой логи chain-контейнера и возьми private key тестового аккаунта:
```bash
docker compose logs chain
```

2. Зарегистрируй seller-пользователя, войди под ним, открой `/wallet`, вставь private key в поле `Dev wallet без MetaMask`, нажми `Link Dev Wallet`.

3. Выйди, зарегистрируй buyer-пользователя, войди под ним, привяжи другой private key из логов `chain`.

4. На `/deals` в поле `seller_id` укажи id seller-пользователя из шапки сайта. Buyer и seller должны быть разными пользователями и разными кошельками.

Dev private key хранится в `localStorage` браузера и нужен только для локальной сети Hardhat.

## Blockchain-фокус проекта

SafeDeal проектируется как мост между:

- **Off-chain слоем** (учет пользователей, авторизация, бизнес-процессы, хранение истории в PostgreSQL),
- **On-chain слоем** (критические этапы escrow-сделки и проверяемость статуса через смарт-контракт).

Это позволяет:

- уменьшить доверие к централизованному серверу,
- сохранить UX веб-приложения,
- добавлять аудитируемые события сделок на уровне блокчейна.

## Что проверить после запуска

1. Регистрация нового пользователя.
2. Логин и наличие cookie.
3. Привязка MetaMask-кошелька или dev private key на странице `Wallet`.
4. Создание и изменение статуса сделки на странице `SafeDeal`.
5. Корректное применение миграций (`alembic current`).
