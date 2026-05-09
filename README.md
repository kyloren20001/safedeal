# SafeDeal

SafeDeal — учебный fullstack-проект для escrow-сделок на блокчейне. Проект объединяет off-chain API на FastAPI/PostgreSQL/Redis и on-chain escrow-логику в смарт-контракте `SafeDealEscrow.sol`.

## Текущий статус

- Регистрация и логин пользователей через JWT cookies и Redis-сессии.
- Привязка кошелька через challenge/signature.
- Dev wallet без MetaMask для локальной Hardhat-сети.
- Создание escrow-сделок через фронт: сначала on-chain transaction, затем запись в backend.
- Отображение ETH-баланса кошельков на фронте.
- Docker Compose поднимает backend, frontend, PostgreSQL, Redis, Hardhat node и деплой контракта.

## Архитектура

### Backend (`backend/`)

- `app/endpoints/auth.py` — login, refresh, logout.
- `app/endpoints/register.py` — регистрация.
- `app/endpoints/wallet.py` — wallet challenge/verify, список кошельков, primary wallet продавца.
- `app/endpoints/deals.py` — создание и синхронизация escrow-сделок, fund/release/refund.
- `app/models/*` — SQLAlchemy-модели `users`, `wallets`, `deals`, `deal_events`.
- `alembic/` — миграции БД.

### Frontend (`frontend/`)

- `src/pages/Wallet.jsx` — MetaMask/dev wallet, привязка адреса, ETH-балансы.
- `src/pages/Deals.jsx` — создание и управление SafeDeal-сделками.
- `src/web3/*` — helpers для Hardhat RPC, dev wallet и балансов.
- `src/api/*` — HTTP-клиент к backend.

### Contracts (`contracts/`)

- `contracts/SafeDealEscrow.sol` — escrow-контракт.
- `scripts/copy-abi.cjs` — копирует ABI во frontend.
- `ignition/modules/SafeDealEscrow.js` — модуль деплоя Hardhat Ignition.

## Escrow-модель

В проекте используется один deployed contract address для всего `SafeDealEscrow`. Новая сделка не получает новый адрес контракта: контракт хранит много сделок внутри `mapping(uint256 => Deal) public deals`.

- `ESCROW_CONTRACT_ADDRESS` / `VITE_ESCROW_CONTRACT_ADDRESS` — общий адрес escrow-контракта.
- `contract_deal_id` — id конкретной сделки внутри смарт-контракта.
- `deals.id` в PostgreSQL — локальный id сделки в backend.

## Быстрый старт через Docker

### Требования

- Docker Engine должен быть запущен. На macOS удобнее всего Docker Desktop.
- Должна работать команда:

```bash
docker compose version
```

### Запуск

1. Создай `.env` в корне проекта на основе `.env.example`.

2. Для Docker должны быть такие host-значения:

```env
DB_HOST=db
REDIS_HOST=redis
CHAIN_RPC_URL=http://chain:8545
VITE_CHAIN_RPC_URL=http://127.0.0.1:8545
```

3. Запусти проект из корня репозитория, где лежит `docker-compose.yml`:

```bash
docker compose up --build
```

Compose поднимет:

- `safedeal_postgres`
- `safedeal_redis`
- `safedeal_chain`
- `safedeal_contracts_init`
- `safedeal_backend`
- `safedeal_frontend`

`contracts-init` компилирует контракт, копирует ABI и деплоит `SafeDealEscrow` в локальную Hardhat-сеть.

## URL после запуска

- Frontend: `http://localhost:5173`
- Backend docs: `http://localhost:8000/docs`
- Hardhat RPC для браузера/dev wallet: `http://127.0.0.1:8545`

## Локальная проверка без MetaMask

Если MetaMask не установлен, используй dev wallet на странице `/wallet`.

1. Получи private keys тестовых Hardhat-аккаунтов:

```bash
docker compose logs chain
```

2. Зарегистрируй seller-пользователя, войди под ним, открой `/wallet`, вставь private key одного аккаунта в блок `Dev wallet без MetaMask`, нажми `Link Dev Wallet`.

3. Выйди, зарегистрируй buyer-пользователя, войди под ним, привяжи другой private key.

4. На `/deals` в поле `Seller ID` укажи id seller-пользователя из шапки сайта.

5. Создай сделку. После создания у сделки должны появиться:

- `contract_address`
- `contract_deal_id`
- `tx_hash`

6. Для перевода денег в escrow нажми `Fund on-chain`. Баланс buyer уменьшится, средства окажутся на контракте.

Dev private key хранится в `localStorage` браузера. Используй это только для локальной Hardhat-сети.

## Проверка балансов

На фронте:

- `/wallet` показывает баланс привязанных кошельков и текущего dev wallet.
- `/deals` показывает текущий dev wallet и его баланс.

Через терминал:

```bash
docker compose exec chain node -e "const { ethers } = require('ethers'); const p = new ethers.JsonRpcProvider('http://127.0.0.1:8545'); p.getBalance('0xАДРЕС').then(b => console.log(ethers.formatEther(b), 'ETH'))"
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
- `GET /wallet/{user_id}/primary`

### Deals

- `POST /deals`
- `GET /deals`
- `GET /deals/{deal_id}`
- `POST /deals/{deal_id}/sync-onchain`
- `POST /deals/{deal_id}/fund`
- `POST /deals/{deal_id}/release`
- `POST /deals/{deal_id}/refund`
- `GET /deals/{deal_id}/events`

## Миграции Alembic

Обычно миграции применяются автоматически при старте backend-контейнера. Вручную:

```bash
docker compose exec backend alembic -c /app/alembic.ini current
docker compose exec backend alembic -c /app/alembic.ini heads
docker compose exec backend alembic -c /app/alembic.ini upgrade head
```

Если локальная БД сломана и данные не нужны:

```bash
docker compose down -v
docker compose up --build
```

## Полезные команды

Перезапустить только frontend:

```bash
docker compose restart frontend
```

Посмотреть логи backend:

```bash
docker compose logs -f backend
```

Посмотреть логи Hardhat node:

```bash
docker compose logs -f chain
```

Остановить проект:

```bash
docker compose down
```

Остановить проект и удалить volumes БД/Redis:

```bash
docker compose down -v
```

## Типичный сценарий проверки

1. Открой `http://localhost:5173`.
2. Зарегистрируй seller.
3. Привяжи seller wallet на `/wallet`.
4. Зарегистрируй buyer.
5. Привяжи buyer wallet на `/wallet`.
6. Создай сделку на `/deals`, указав `Seller ID`.
7. Нажми `Fund on-chain`.
8. Проверь изменение балансов на `/wallet`

