# Pride

Pride — B2B-портал производителя товаров для уборки и ухода. Посетитель изучает ассортимент и подаёт заявку на сотрудничество. После одобрения покупатель видит цены своей компании, отправляет заявки на заказ и обсуждает их с менеджером. Сотрудники Pride обрабатывают заявки, согласуют предложения и отслеживают статусы заказов.

## Как устроен портал

| Компонент | Назначение |
| --- | --- |
| [Фронтенд](frontend/) | Next.js и React. Публичная витрина, кабинет покупателя и рабочее место сотрудника. Сервер Next.js обращается к Medusa через `MEDUSA_URL`. |
| [Бекенд](backend/) | Medusa. Каталог и цены, допуск компаний, заказы, сообщения и вложения. PostgreSQL хранит данные портала. Dragonfly обслуживает очередь событий, блокировки и рабочие процессы. |

## Быстрый локальный запуск

Понадобятся Node.js 24, Bun 1.4.4 и Docker Desktop с Compose v2 в режиме Linux-контейнеров. Команды ниже рассчитаны на PowerShell. Оба терминала открой в корне репозитория.

**1. Подготовь окружение бекенда** в первом терминале.

```powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

В `backend/.env` замени шаблоны. Для `POSTGRES_PASSWORD` и пароля внутри `DATABASE_URL` используй одно значение. Для `JWT_SECRET` и `COOKIE_SECRET` сгенерируй ещё по одному значению той же командой.

**2. Запусти базу, примени миграции и запусти Medusa** в том же терминале.

```powershell
docker compose up -d --wait postgres dragonfly
bun install --frozen-lockfile
bun run db:migrate
bun run dev
```

Готовность API можно проверить по адресу [127.0.0.1:9000/health](http://127.0.0.1:9000/health). Новая база пуста. Создание администратора и загрузка демонстрационного товара описаны в [руководстве по локальной разработке](docs/local-development.md).

**3. Запусти фронтенд** во втором терминале.

```powershell
cd frontend
bun install --frozen-lockfile
bun run dev
```

Открой [главную страницу](http://localhost:3000/). Форма заявки на сотрудничество доступна по пути `/apply`, вход покупателя — `/login`, вход сотрудника — `/staff/login`.

## Тесты и сборка

| Папка | Команда | Что проверяет |
| --- | --- | --- |
| `backend/` | `bun run test` | Автономные тесты правил портала и конфигурации |
| `backend/` или `frontend/` | `bun run typecheck` | Типы соответствующего приложения |
| `backend/` или `frontend/` | `bun run build` | Сборка соответствующего приложения |
| `backend/` | `bun run test:smoke`, `bun run test:admission` | HTTP API и сценарии допуска на запущенном бекенде с тестовыми данными |
| `frontend/` | `bun run test:smoke` | Страницы работающего портала и доступ по ролям |
| `frontend/` | `bun run test:browser` | Допуск сотрудников и путь заказа от заявки до отгрузки в Chromium. [Подготовка и запуск](docs/local-development.md#браузерные-тесты) |

Для интеграционных тестов используй отдельную тестовую базу. Порядок подготовки данных и запуска обоих приложений приведён в [интеграционном workflow](.github/workflows/integration.yml).

## Деплой и CI/CD

GitHub Actions проверяет pull request в `main` и изменения после push в `main`. Основной workflow проверяет типы, запускает автономные тесты бекенда и собирает оба приложения. Интеграционный workflow поднимает PostgreSQL и Dragonfly, применяет миграции и запускает HTTP-тесты и браузерные сценарии допуска и заказа. [Основной workflow](.github/workflows/ci.yml) · [История запусков](https://github.com/Nonexisten1/pride/actions)

Документирован локальный запуск, включая запуск собранных приложений. Автоматической выкладки на VPS в workflow нет. Развёртывание в production пока не подтверждено.

## Документация

- [Локальная разработка](docs/local-development.md) — настройка окружения, администратор, тестовые данные, сборка и мониторинг в Grafana.
- [Допуск компаний](docs/tasks/client-admission/API.md) и [каталог покупателя](docs/tasks/customer-catalog/API.md).
- [Заявки на заказ](docs/tasks/order-requests/API.md), [чат компании](docs/tasks/company-chat/API.md) и [статистика менеджеров](docs/tasks/manager-statistics/API.md).
