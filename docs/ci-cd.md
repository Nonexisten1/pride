# GitHub Actions и staging

Workflow [CI/CD](../.github/workflows/ci.yml) запускается для PR в `main`, merge queue, push в `main` и по запросу. Обязательные проверки `backend` и `frontend` отражают итог проверок до выпуска, включая Chromium E2E. Выпуск запускается только на `main`.

| Этап | Что проверяется |
| --- | --- |
| 1. Diff и кеш | `git diff --check`, проверки контракта workflow, статистика изменений и кеш пакетов по версии Bun и lockfile. |
| 2. Качество | ESLint, TypeScript, CodeQL и unit-тесты обоих приложений. SonarQube получает два отчёта LCOV и проверяет Quality Gate на `main` и во внутренних PR. |
| 3. Интеграция и SCA | `bun audit` обоих приложений, HTTP-интеграция на чистой базе и обновление восстановленной базы с данными базового коммита. |
| 4. Образы | Сборка Linux amd64, проверка Trivy и Clair, отчёты в артефактах запуска. |
| 5. E2E и выпуск | Playwright на собранных образах, трассы при падении и публикация в GHCR с сохранением digest. При выкладке на staging резервная копия проверяется восстановлением во временную БД до миграции. |
| 6. Smoke | После выкладки проверяются HTTPS, контракт публичного каталога, перенаправление гостя на вход и digest запущенных образов. |

CodeQL, SCA, Trivy и Clair блокируют выпуск при High или Critical. Ошибка сканирования или отсутствие отчёта тоже блокируют выпуск. CodeQL проверяет порог во всех запусках, включая PR и очередь слияния. SonarQube проверяет `main` и PR из веток этого репозитория. Код из форка может пройти тесты, но обязательная проверка `backend` требует доверенный PR с SonarQube. Сопровождающий переносит проверенный коммит в ветку основного репозитория и открывает PR из неё.

Перед загрузкой LCOV проверяются пути и номера строк. Node иногда добавляет к транспилированному TypeScript ветви `BRDA:undefined`. Эти ветви без строки источника исключаются, их количество выводится в лог, а счётчики пересчитываются по оставшимся ветвям.

## Подключение сканеров

Оба приложения собираются на Node.js 24 для Alpine Linux. В конечный образ
из `scratch` попадают Node.js, приложение и минимальный набор пакетов Alpine
с базой APK. Оболочки и менеджера пакетов в нём нет. Сборка и запуск используют
musl, чтобы нативные модули, включая Sharp, совпадали с системной библиотекой.
Процесс работает под UID 65532, домашний каталог — `/home/nonroot`.

При обновлении Node.js меняйте версию и digest в обеих сборках. Проверяйте
миграцию на пустой БД, запуск Medusa, обработку изображения и E2E. В Linux
для проверки правил сканирования запустите `python3 -B .github/ci/test_image_scan.py`
из корня проекта с установленными Bash и jq. Тесты не обращаются к реестру.

CodeQL использует встроенный токен GitHub Actions с правом `security-events: write` только в задаче SAST. Анализ выполняется и для PR из форков. Результаты доступны в **Security → Code scanning**. Для этого workflow используется расширенная конфигурация CodeQL. Если включена настройка **Default setup**, переключите её на **Advanced**. Для ветки `main` правило **Require code scanning results** требует CodeQL с порогом **High or higher** для security alerts и **None** для остальных alerts. [Настройка CodeQL](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configuring-advanced-setup-for-code-scanning) · [Правило слияния](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/manage-your-configuration/set-merge-protection)

Настройки SonarQube хранятся в GitHub Environment `ci-scanners`, доступном только для ветки `main`.

| Тип | Имена и значения |
| --- | --- |
| Variables | `SONAR_HOST_URL` — HTTPS URL, `SONAR_PROJECT_KEY` — ключ проекта с настроенным Quality Gate, `SONAR_ORGANIZATION` — ключ организации для SonarQube Cloud. |
| Secret | `SONAR_TOKEN` — токен анализа проекта. |

Для SonarQube Cloud Pride используются `https://sonarcloud.io`, проект `Nonexisten1_pride` и организация `nonexisten1`. Переключите **Automatic Analysis** в **Off** в настройках **Analysis Method** проекта, чтобы анализ выполнялся из GitHub Actions. [Инструкция SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/getting-started/github)

Clair запускается на runner с отдельным PostgreSQL и временным реестром. Для обнаруженной версии Alpine нужны обе базы SecDB: `main` и `community`. CI проверяет digest, версию ОС и наличие musl в отчёте Clair, а также распознавание Alpine и пакетов Node.js в Trivy. Обновление OSV в Clair 4.9.0 падает на текущих данных, поэтому проверка npm-пакетов проходит через Trivy и Bun audit. [Ошибка Claircore](https://github.com/quay/claircore/issues/2017)

До первого запуска внутреннего PR создайте окружение `ci-scanners-pr` с подтверждением от ревьюера и доступом для `refs/pull/*/merge`. Добавьте те же переменные SonarQube и отдельный секрет `SONAR_TOKEN` с правом анализа проекта. Убедитесь, что редакция SonarQube поддерживает анализ PR. Workflow требует эту конфигурацию при каждом доверенном PR. [SonarQube и GitHub Actions](https://docs.sonarsource.com/sonarqube-server/2025.4/devops-platform-integration/github-integration/adding-analysis-to-github-actions-workflow)

## Подготовка staging

Выкладка и smoke на VPS включаются переменной репозитория `STAGING_ENABLED=true`. До её включения workflow на `main` выполняет CI и публикует проверенные образы в GHCR.

1. На Linux amd64 VPS подготовьте Docker Engine и Compose v2 с поддержкой `up --wait`. Скопируйте [deploy/compose.yaml](../deploy/compose.yaml) в каталог выкладки и создайте рядом `staging.env` на основе [примера](../deploy/staging.env.example). Установите права `0600` на файл. Пользователю выкладки нужны доступ к Docker и право записи в каталог. Для закрытых пакетов настройте вход в GHCR на сервере с правом чтения.
2. Настройте TLS-прокси на loopback-порты `3000` и `9000`. Проверьте, что корневая страница фронтенда и `/health` backend открываются по HTTPS. Укажите фактические origin в `STORE_CORS`, `ADMIN_CORS` и `AUTH_CORS`. В примере `sslmode=disable` применяется к PostgreSQL в закрытой сети Compose. Для внешней базы используйте её настройки TLS.
3. GitHub Environment `staging` допускает только ветку `main`. Начальные значения `STAGING_USER` и `STAGING_PATH` — `pride-deploy` и `/opt/pride-staging`. Добавьте `STAGING_HOST`, `STAGING_FRONTEND_URL`, `STAGING_BACKEND_HEALTH_URL` и секреты `STAGING_SSH_KEY`, `STAGING_KNOWN_HOSTS`. Сверьте ключ хоста через доверенный канал. SSH использует порт 22.
4. Когда VPS и окружение готовы, задайте `STAGING_ENABLED=true` в **Settings → Secrets and variables → Actions → Variables → Repository variables**. Запустите workflow для актуального `main`. Перед миграцией он сохраняет дамп PostgreSQL в `backups/` на VPS, восстанавливает его во временную БД и сравнивает список таблиц портала. Предусмотрите место для дампа и временной копии. Для ручного отката используйте предыдущие digest и сначала проверьте совместимость с текущей схемой.

Каждый релиз доставляет `compose.yaml` и `uploads.compose.yaml`. При первом запуске основной файл на VPS должен совпадать с версией из Git. Далее скрипт сравнивает его с последней управляемой копией `.compose.yaml.managed`. Если файл изменён вручную и отличается от входящего, выкладка остановится. Сохраните локальные изменения, согласуйте их с версией в Git и повторите выпуск. Секреты остаются в `staging.env`.

Для чата задайте `STORE_CORS` равным публичному адресу портала без пути и завершающего слеша. Frontend получает его как `PORTAL_ORIGIN`. Smoke открывает `/chat-live` через публичный HTTPS-домен с заведомо недействительной сессией: ожидается переход на WebSocket и закрытие с кодом 1008 без сообщений. Отказ 403 до открытия соединения останавливает выпуск. Доставку ответа менеджера проверяет Chromium в двух авторизованных сессиях CI.

Для ручного пересоздания бэкенда используйте `-f compose.yaml -f uploads.compose.yaml`. Чтобы переопределить адрес новых загрузок, укажите в `staging.env` переменную `MEDUSA_FILE_BASE_URL` с публичным HTTPS-адресом, который заканчивается на `/static`.

Загрузки Medusa хранятся в томе `pride-staging-medusa-uploads`. При первом переходе выкладка коротко останавливает бэкенд и переносит файлы из текущего контейнера. Smoke проверяет подключение тома. Храните резервную копию тома вместе с дампами PostgreSQL. Если файл уже исчез из старого контейнера, восстановите его из копии или загрузите оригинал заново и привяжите его в Medusa.

### Ротация образов staging

На VPS нужны Python 3.10+ и `flock`. После всех проверок `Smoke` шаг
`Rotate staging images` сохраняет в `$STAGING_PATH/releases.json` текущую
и две предыдущие успешные пары backend/frontend. Повтор той же пары не
вытесняет резервную. Файл содержит номер запуска, коммит, время UTC и
полные ссылки GHCR с SHA-256. Порядок — от новой пары к старой.

По умолчанию шаг только обновляет историю и выводит `keep` и `candidate`.
Дождитесь трёх разных успешных пар и проверьте список. Для удаления при
следующих успешных выкладках задайте переменную окружения GitHub `staging`
`STAGING_IMAGE_ROTATION=apply`. Чтобы вернуться к просмотру, уберите переменную.
При ошибке шага проверьте журнал и историю до следующего запуска: ротация
не откатывает уже выложенное приложение. Для отката вручную проверяйте
совместимость старой версии со схемой БД.

Из корня репозитория в Bash (SSH-профиль `pride-deploy` должен вести на staging):

```bash
python3 -B deploy/test_rotation.py
ssh pride-deploy 'python3 - /opt/pride-staging' < deploy/rotate_images.py
```

Для проверки до накопления истории можно передать `--preview-json` со
списком проверенных релизов. Этот режим не записывает историю и несовместим
с `--apply`. Если истории нет, автоматический шаг начинает её с текущей пары.
При неполной истории удаление пропускается. При расхождении с контейнерами,
повреждённом файле или занятой блокировке каталога шаг останавливается.

Удаление ограничено локальными ссылками по digest без тега из `pride-backend`
и `pride-frontend`. Образы всех контейнеров, включая остановленные, защищены.
Скрипт не чистит тома, дампы, инфраструктурные образы или GHCR. Изменение
свободного места измеряется на разделе каталога выкладки, а не суммой размеров образов.

## Grafana на staging

Grafana использует текущий staging-проект Compose и действующий Caddy. Prom++ опрашивает `backend:9000/metrics` по сети Compose. Caddy публикует интерфейс Grafana и возвращает `404` для `/metrics` на публичном backend.

1. Создайте DNS-запись поддомена на VPS. Администратор VPS один раз добавляет хост Grafana в Caddy и правило для метрик в блок публичного backend. Проверьте конфигурацию Caddy перед перезагрузкой.

   ```caddyfile
   metrics.example.test {
       reverse_proxy 127.0.0.1:3300
   }
   ```

   В HTTPS-блоке backend добавьте следующий `handle` перед обработчиком по умолчанию.

   ```caddyfile
   @pride_metrics path_regexp (?i)^/metrics/?$
   handle @pride_metrics {
       respond 404
   }
   ```

2. Установите `STAGING_GRAFANA_URL` в GitHub Environment `staging`, например `https://metrics.example.test/`. Следующий релиз `main` загрузит Compose и конфигурацию, создаст секреты на VPS и запустит Grafana с Prom++. Скрипту на VPS для этого нужны `openssl`, `curl` и `python3`.
3. Проверьте, что шаг `Smoke` подтвердил HTTPS, закрытие анонимного доступа к дашбордам, публичный `404` для `/metrics` и успешный внутренний опрос Medusa. Для первого входа используйте `admin` и пароль из `monitoring/secrets/grafana-admin-password` в каталоге выкладки. Храните пароль в менеджере паролей. Вызовите `/portal/callback-hours` и проверьте его на дашборде `Pride · staging`.

Графики ресурсов показывают CPU в занятых ядрах, память и дисковый I/O VPS и контейнеров `backend` и `postgres`. `node_exporter` читает метрики VPS. Для двух контейнеров коллектор читает Linux cgroup v2 каждые пять секунд. Выкладка обновляет соответствие контейнеров и cgroup. После ручного пересоздания контейнеров запустите штатную выкладку для обновления этого соответствия. Панели пула показывают соединения, выданные Medusa, число ожидающих запросов и p95 времени захвата, включая создание нового соединения. Для наблюдения задержки откройте публичный каталог.

Workflow **Staging external API probe** проверяет публичный `/portal/callback-hours` с GitHub-hosted runner раз в 15 минут. После первой выкладки можно нажать **Run workflow** на ветке `main`, чтобы получить первую точку сразу. Через 30 минут без нового результата панели показывают пропуск. Если VPS недоступен и по SSH, результат пробы остаётся в Actions, а панели на VPS перестают показывать устаревшие данные.

Grafana сохраняет настройки в томе `grafana-data`. Prom++ хранит метрики до 7 дней с лимитом хранения 512 МБ. Для остановки мониторинга уберите `STAGING_GRAFANA_URL`, остановите `grafana`, `prompp`, `node-exporter` и `container-metrics` с тем же overlay и примите следующий релиз backend без overlay. Секреты и тома сохраняются.

## Локальная проверка workflow

Из корня запустите `actionlint .github/workflows/ci.yml` и `python .github/ci/test_pipeline.py` с установленным PyYAML. Сборки можно проверить командами `docker build backend` и `docker build frontend`. В CI оба образа передаются между задачами как OCI-архивы.

## Почта восстановления на staging

В GitHub Environment `staging` задайте переменную `SMTP_USER` (полный адрес
Gmail) и секрет `SMTP_PASSWORD` (пароль приложения Google без пробелов).
Job выкладки передаёт их по SSH в закрытый файл `.smtp.env` на VPS. Compose
передаёт этот файл серверу и обработчику Medusa. Для этой конфигурации нужен Compose v2.24
или новее. GitHub Actions не использует Gmail в проверках PR: интеграционные
тесты отправляют письма в локальный тестовый ящик Mailpit.

После выкладки запросите восстановление для выделенного тестового клиента
или менеджера. Проверьте письмо, переход по HTTPS и вход с новым паролем.
Отдельно проверьте ручной сброс из резервной записи администратора. Обычный
smoke пароли не меняет и писем не отправляет. Если оба параметра SMTP убраны
из Environment, следующая выкладка отключит отправку на staging.

### Приглашения на staging

Сервер создаёт приглашение и запись в очереди одной транзакцией. Worker из
того же образа проверяет очередь каждые 10 секунд. При первом деплое скрипт
создаёт на VPS закрытый файл `.env.invitation` с ключом `INVITATION_MAIL_KEY`.
Сохраните его отдельно от дампа. Без исходного ключа Worker не восстановит
ссылки из очереди. Ручная передача ссылки при выдаче остаётся доступной.

В `staging.env` задайте один из режимов и пересоздайте `backend` и `worker`:

- `EMAIL_DELIVERY_MODE=allowlist` (по умолчанию): укажите тестовые адреса
  через запятую в `EMAIL_ALLOWED_RECIPIENTS`. Пустой список запрещает отправку.
- `EMAIL_DELIVERY_MODE=redirect`: укажите один тестовый адрес в `EMAIL_REDIRECT_TO`.
  Только он получит действующие ссылки. Используйте исключительно тестовые данные.

Режим действует для приглашений, уведомлений по анкетам и заказам, писем
о смене пароля и отключении доступа. Восстановление пароля работает отдельно.
Закупщик выбирает события в разделе «Уведомления» своего кабинета, менеджер —
в кабинете сотрудника. Отписка не скрывает историю чата и не отключает письма
безопасности. Для старых заказов без автора и заказов отключённого закупщика
проверьте список разрешённых адресов всех активных закупщиков компании.

Проверьте на разрешённом ящике тему с `[STAGING]`, переход к активации и вход.
Заблокированное письмо не отправится после смены настроек: выдайте новую ссылку.

Локально используйте `capture` и Mailpit по примеру `backend/.env.example`.
Без режима доступна только ручная выдача. Для проверки очереди запустите
из `backend` с тестовой PostgreSQL и установленными зависимостями:

```bash
TEST_DATABASE_URL="$DATABASE_URL" node --test tests/invitation-outbox.integration.cjs
```

### Восстановление очереди приглашений

Перед восстановлением остановите Worker и задайте `EMAIL_RECOVERY_PAUSED=true`
в `staging.env`. Для физического снимка VPS исключите автозапуск Worker до
проверки: такой снимок сохраняет и разрешение. Дампы `deploy/staging.sh` не
содержат разрешения. Штатный перезапуск не сбрасывает его.

В восстановленной базе выполните от имени администратора:

```sql
UPDATE portal_mail_control SET paused = true;
SELECT id, role, created_at, status, attempts FROM portal_invitation_outbox
WHERE status IN ('pending', 'retrying', 'processing', 'unknown') ORDER BY created_at;
```

Сверьте операции с почтовым провайдером. Для уже отправленных или спорных
заданий в `pending` и `retrying` установите `status = 'cancelled'` по их `id`.
`unknown` не повторяется автоматически. Только после проверки разрешите отправку:

```sql
INSERT INTO portal_mail_control (paused, approved_table)
VALUES (false, 'portal_mail_control'::regclass)
ON CONFLICT (singleton) DO UPDATE SET paused = false, approved_table = excluded.approved_table;
```

Уберите паузу в `staging.env` и пересоздайте Worker.

## Локальные проверки перед PR

Обновите `origin/main` командой `git fetch origin`. Запускайте проверку из
чистого checkout точного коммита, который отправите в PR. Для связанного
`git worktree` выполните в PowerShell:

```powershell
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$gitCommonDir = git rev-parse --path-format=absolute --git-common-dir
if ($LASTEXITCODE) { throw 'Не удалось определить основной репозиторий' }
$primary = Split-Path -Parent $gitCommonDir
$runner = Join-Path $primary '.github/ci/run-local-pr.ps1'
if (-not (Test-Path -LiteralPath $runner -PathType Leaf)) { throw "Нет скрипта: $runner" }
& $runner
if ($LASTEXITCODE) { throw 'Локальные проверки не прошли' }
```

Из отдельного клона вызовите тот же скрипт по абсолютному пути из основной
рабочей папки. Нужны настроенный локальный runner, `act`, Node.js 24,
Bun 1.4.4 и Python. Runner запускает `act` с `--rm`. Не открывайте и не
обновляйте PR, если он завершился с ошибкой или недоступен. Если изменили
коммит, запустите проверку снова.

## Предварительный анализ SonarCloud

Если на рабочей машине настроены SonarScanner и `.tools/sonar-local/run.ps1`,
запустите проверку исходников из того же окна PowerShell 7 в проверяемом
worktree перед отправкой коммита. Переменная `$primary` задана выше:

```powershell
$commit = git rev-parse HEAD
if ($LASTEXITCODE) { throw 'Не удалось определить коммит' }
& (Join-Path $primary '.tools/sonar-local/run.ps1') -Mode candidate -Ref $commit
```

Скрипт загружает отчёт в отдельный проект `nonexisten1_pride-local-checks`,
не меняя анализ `main` и PR. Токен этого проекта настраивается один раз через
`-ConfigureToken` и хранится вне репозитория в зашифрованном виде. Проверка
не заменяет `run-local-pr.ps1` и Quality Gate в GitHub Actions.

## Подсказка по ИНН на staging

В приватном `staging.env` на VPS задайте `DADATA_API_KEY` — API-ключ DaData,
не секретный ключ. При следующем пересоздании бэкенда Compose прочитает ключ
из файла. Без ключа или при сбое DaData клиент может заполнить анкету вручную.
После выкладки проверьте одну организацию и одного ИП через форму заявки;
не используйте для подачи реальные контактные данные.

Перед открытием нового приёма проверьте ИНН старых действующих компаний.
Для каждой проверенной пары существующего ID и ИНН выполните команду в
окружении бэкенда (ниже условные значения; замените их подтверждёнными):

```bash
COMPANY_ID=pco_example COMPANY_INN=7707083893 \
  node ./node_modules/@medusajs/cli/cli.js exec ./src/scripts/company-inn.ts
```

Команда не меняет ID кабинета, участников, заказы и чат. Она не позволяет
перезаписать другой уже назначенный ИНН. Если один ИНН относится к двум
старым карточкам, разберите совпадение вручную; не объединяйте кабинеты скриптом.
