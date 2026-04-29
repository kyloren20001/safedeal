## Описание проекта

>Небольшой асинхронный сервис регистрации/аутентификации на FastAPI с хранением пользователей в PostgreSQL, шифрованием полей (Fernet), хешированием паролей (bcrypt), хранением валидных JWT в Redis и выставлением JWT в cookie при логине. Основные реализации — конфиг, модели пользователя, CRUD, эндпоинты `/auth` и `/permission`.
## Структура проекта

``` structure
project_name/
│
├── alembic/ # Миграции базы данных (Alembic)
│   ├── versions/ # Файлы миграций
│   ├── env.py # Конфигурация Alembic
│   └── script.py.mako # Шаблон для генерации файлов миграций.
│
├── backend/
│ ├── app/
│ │ ├── endpoints/
│ │ │ ├── auth.py # Аунтефикация
│ │ │ ├── debug.py # Кто я?
│ │ │ ├── github_oauth.py
│ │ │ ├── news.py # Новости
│ │ │ └── register.py # Регистрация
│ │ │
│ │ ├── models/ # модели
│ │ │ ├── news.py # Классы новостей
│ │ │ └── user.py # Класс пользователя
│ │ │
│ │ ├── base.py # Иморт БД
│ │ ├── config.py # Настройки pydantic
│ │ ├── crud_user.py # Crud-операци
│ │ ├── dynamic.py # Построение схемы регистрации
│ │ ├── logger.py # Логи
│ │ ├── main.py # Иницилизация приложения
│ │ ├── metrics.py # Метрики приложения
│ │ ├── middleware.py
│ │ ├── redis_client.py # Иницилизация Redis
│ │ ├── security.py # Шифрование
│ │ ├── session.py # Фабрика сессий
│ │ └── ...
│ │
│ ├── .env.example # Пример переменных окружения
│ ├── alembic.ini
│ ├── Dockerfile
│ ├── requirements.txt
│ └── entrypoint.sh # Точка входа
│
├── frontend/
│ ├── src/ # Исходный код фронтенд-приложения
│ │ ├── api/ # Модули для взаимодействия с backend API
│ │ │ ├── api.js # Базовая конфигурация HTTP-клиента (URL, headers)
│ │ │ ├── auth.js # Запросы авторизации и регистрации пользователя
│ │ │ ├── comments.js # API-методы для работы с комментариями
│ │ │ └── news.js # API-методы для работы с новостями
│ │ │
│ │ ├── components/ # Переиспользуемые React-компоненты
│ │ │ ├── CommentsList.jsx
│ │ │ ├── Header.jsx # Шапка сайта и навигация
│ │ │ └── NewList.jsx # Компонент отображения списка новостей
│ │ │
│ │ ├── pages/ # Страницы приложения (маршруты)
│ │ │ ├── CreateNews.jsx
│ │ │ ├── Home.jsx # Главная страница
│ │ │ ├── Login.jsx # Страница входа
│ │ │ ├── NewsPage.jsx
│ │ │ └── Register.jsx
│ │ │
│ │ ├── App.jsx # Корневой компонент приложения
│ │ ├── frontall.txt # idk
│ │ ├── index.css # Глобальные стили
│ │ └── main.jsx # Точка входа React-приложения
│ │
│ ├── Dockerfile
│ ├── index.html # HTML-шаблон
│ ├── package-lock.json # Зафиксированные версии npm-зависимостей
│ ├── package.json # Описание проекта и зависимостей npm
│ └── vite.config.mjs # Конфигурация сборщика Vite
│
├── tests/
│   └── api/
│       └── test_register.py # Тесты
│
│
├── .gitignore
├── .gitlab-ci.yml
├── docker-compose.yml
├── Dockerfile
├── conftest.py # Фикстуры
├── requirements.txt # Зависимости проекта
└── README.md # Описание проекта
```

## Быстрый старт (requirements)

1. **Python**

Используйте Python 3.10+.

2. **Установите зависимости**
```bash
python -m venv .venv

source .venv/bin/activate

pip install -r requirements.txt

```
#### Docker Compose

1. **Подготовка окружения**

  

>В каталоге `/backend` проекта создайте файл `.env` (или отредактируйте существующий) и заполните все переменные: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `SECRET_KEY`, `FERNET_KEY`, `ACCESS_TOKEN_EXPIRE_SECONDS`, `REDIS_URL`, `SECURE_COOKIES` и т.д. Пример:


```env

DB_HOST=localhost

DB_PORT=5432

DB_NAME=mydb

DB_USER=myuser

DB_PASSWORD=

REDIS_HOST=localhost

REDIS_PORT=6379

SECRET_KEY=

ALGORITHM=HS256

JWT_ALGORITHM=HS256

FERNET_KEY=

ACCESS_TOKEN_EXPIRE_SECONDS=2592000

#month

REDIS_URL=redis://localhost:6379/0

SECURE_COOKIES=0

```

2. **Сборка и запуск (локальная dev-среда)**

Соберём образы и поднимем сервисы в фоновом режиме:
```bash
# из корня проекта
docker-compose up --build -d
```

`app` будет ждать Postgres и Redis, выполнит `alembic upgrade head` (если alembic установлен в образе) и затем запустит uvicorn.

3. **Просмотр логов и состояния**
```bash
# смотреть логи приложения в реальном времени
docker-compose logs -f app

# логи postgres или redis
docker-compose logs -f postgres
docker-compose logs -f redis

# статус контейнеров

docker-compose ps
```

4. **Применять миграции вручную (опционально)**

Если хотите запускать миграции вручную или при проблемах:
```bash
# выполнить alembic внутри контейнера app (требует alembic в образе)
docker-compose run --rm app alembic upgrade head

# или если вы добавили отдельный сервис migrate:
docker-compose run --rm migrate
```

6. **Остановить / удалить**
```bash
# остановить (контейнеры сохраняются)
docker-compose stop

# остановить и удалить контейнеры (volumes останутся)
docker-compose down

# удалить контейнеры + volumes (удалит данные Postgres)
docker-compose down -v
```

## Настройка Alembic и работа с миграциями
#### Используемая строка подключения (пример)
В `.env` укажите (пример для asyncpg):

```
DATABASE_URL=postgresql+asyncpg://myuser:secret@localhost:5432/mydb
```

В `alembic.ini` можно не указывать URL или поставить заглушку — в `env.py` мы будем подставлять `DATABASE_URL` из окружения/Settings.

#### Базовые команды Alembic (работайте из корня проекта)

**Создать ревизию (ручная)**

```bash

alembic revision -m "create users table"
```

**Автогенерация ревизии (сравнение моделей и БД)**

```bash
alembic revision --autogenerate -m "add column foo to users"
```

Проверьте сгенерированный файл миграции вручную — автогенерация может не корректно определить все изменения (особенно для сложных/кастомных типов).

**Применить миграции (upgrade)**

```bash
alembic upgrade head
```

**Просмотр истории и статуса**

```bash
alembic history --verbose # история ревизий
alembic current # текущая ревизия базы
alembic heads # последние ревизии (heads)
alembic show <revision_id> # показать файл ревизии
```

## Как правильно обновлять схему

#### Локальная разработка (рекомендации)

1. Перед изменением моделей убедитесь, что PostgreSQL и Redis запущены.

2. Меняете модели (SQLAlchemy).

3. Создаёте ревизию `alembic revision --autogenerate -m "описание"`.

4. Просматриваете и при необходимости правите файл миграции.

5. Применяете `alembic upgrade head`.

6. Тестируете приложение.

#### Миграции и Redis

Redis используется в проекте для хранения активных JWT (TTL). Миграции Alembic не затрагивают Redis.

Перед запуском приложения убедитесь, что Redis доступен, иначе механика проверки сессий будет некорректной (login может работать, но subsequent checks зависят от Redis).

#### Изменения типов и data migration

Для изменения типов колонок/переноса данных пишите миграцию вручную и включайте операции `ALTER TABLE` и/или перенос данных через `op.execute(...)`.

## Эндпоинты и примеры использования

#### Регистрация пользователя

>`POST /auth/register` — создаёт пользователя. Тело зависит от `settings.REGISTRATION_FIELDS` (по умолчанию: `email, password, first_name, last_name, phone_number, company, position`). Ответ — модель `UserOut` (id, email, first\_name, last\_name).

**Пример curl:**

```bash
curl -X POST http://127.0.0.1:8000/auth/register \
-H "Content-Type: application/json" \
-d '{"email":"user@example.com","password":"pass123","phone_number":"123","company":"X","position":"dev"}'
```

#### Login

>`POST /auth/login` — принимает `{ "email", "password" }`, проверяет пользователя, создаёт JWT, сохраняет ключ `jwt:{token}` в Redis с TTL и ставит cookie `access_token` (httponly). В ответе JSON также возвращается `access_token` и `token_type`.

Пример curl (возвращает JSON с токеном и устанавливает cookie):

```bash

curl -c cookies.txt -X POST http://127.0.0.1:8000/auth/login \
-H "Content-Type: application/json" \
-d '{"email":"user@example.com","password":"pass123"}'
```

#### Logout

>`POST /auth/logout` — удаляет ключ из Redis и удаляет cookie `access_token`. Если токен отсутствует или недействителен — возвращается сообщение `No active session`.

**Пример:**

```bash

curl -b cookies.txt -c cookies.txt -X POST http://127.0.0.1:8000/auth/logout

```

## Безопасность: что сделано

**Защищённые эндпоинты (permission)**

>`GET /permission`, `GET /permission/user`, `GET /permission/admin` — используют `access_token` из cookie для извлечения user\_id из Redis и получения User из БД. `admin` требует `user.is_admin==True`. Внутренняя функция зависимости `get_current_user` читает cookie и Redis.

**Хранение паролей**

Пароли в проекте хешируются с использованием библиотеки Passlib и алгоритма Argon2.
При создании пароля вызывается `pwd_context.hash(password)`, внутри которого автоматически генерируется уникальная соль для каждого пользователя. Эта соль встраивается непосредственно в строку хеша и сохраняется вместе с ним в поле `hashed_password`.

При проверке пароля используется `pwd_context.verify(password)`: библиотека сама извлекает соль из сохранённого хеша и выполняет проверку.
Отдельное хранение соли в базе данных не требуется, так как Argon2 по умолчанию работает с солью и полностью управляет ею внутри хеша.

**Cookie и JSON**

Токен выставляется в HTTP-only cookie (клиентский JavaScript не может его прочитать).

> Кроме того, endpoint возвращает `access_token` в JSON для тестирования!

**Шифрование персональных полей**

Поля `first_name`, `last_name`, `phone_number`, `position`, `company` шифруются в БД с помощью `EncryptedString` (Fernet).

**Экспорт пользователей в CSV с мастер-паролем**

В проекте есть функция `export_users_to_csv(session, filename="users.csv")`, которая экспортирует все записи `users` в CSV (использует `asyncio.to_thread` для записи в файл). Можно вызывать из отдельного скрипта.

**Быстрая генерация ключа**

```sh

SECRET_KEY=$(openssl rand -hex 32)

echo $SECRET_KEY

```

**Быстрая генерация ключа Fernet**

```sh

python - <<'PY'
from cryptography.fernet import Fernet
print(Fernet.generate_key().decode())
PY
```

## Как тестировать работу API после запуска

```bash
# регистрация
curl -X POST http://127.0.0.1:8000/auth/register -H "Content-Type: application/json" -d '{"email":"user@example.com","password":"pass123","first_name":"Ivan","last_name":"Ivanov", "position":"CEO", "phone_number":"797731002923","company":"GSP"}'

# логин — сохранит cookie в cookies.txt и вернёт JSON с access_token
curl -c cookies.txt -X POST http://127.0.0.1:8000/auth/login \
-H "Content-Type: application/json" \
-d '{"email":"user@example.com","password":"pass123"}'

# получить защищённый эндпоинт, используя cookie
curl -b cookies.txt http://127.0.0.1:8000/permission/user

# получить token из JSON (при наличии jq)
TOKEN=$(curl -s -X POST http://127.0.0.1:8000/auth/login \
-H "Content-Type: application/json" \
-d '{"email":"user@example.com","password":"pass123"}' | jq -r .access_token)
echo $TOKEN
```

##  Тестирование

Приложение тестировалось через **Postman, Brave browser** и **curl** под сервером **Uvicorn, NodeJS, vite**.

## Про .env.example
Переменные окружения оставленны !специально! для облегчения тестирования преподавательскому составу

## Метрики и логгирование

Настроено взаимодействие с prometheus, grafana 

![grafana dashboard](image.png)

![grafana-2](image-1.png)

prometheus:

![prometheus](image-3.png)

есть метрики уведомлений о новостях, они в норме. логгирование переписал в Json



## Отладка типичных проблем

#### 1. Контейнер app застрял на ожидании Postgres/Redis

* Проверьте `docker-compose logs postgres` и `docker-compose logs redis` — запущены ли сервисы.
	
* Убедитесь, что значения `DB_HOST` и `REDIS_HOST` в `.env` совпадают с именами сервисов в `docker-compose.yml` (`postgres`, `redis`).

#### 2. Alembic падает при `alembic upgrade head`

* Посмотрите логи `docker-compose logs app` — там будет трассировка ошибки SQL.
	
* Частая причина: mismatch `target_metadata` в `alembic/env.py` (не импортированы ваши модели), или неинициализированные кастомные типы. Временно можно закомментировать автоматический запуск миграций в entrypoint и выполнять их вручную после правок.

#### 3. Redis недоступен

* Проверьте `docker-compose logs redis`.
	
* Убедитесь, что `REDIS_URL`/`REDIS_HOST` и порт совпадают с настройками контейнера.
