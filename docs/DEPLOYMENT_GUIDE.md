# 🚀 Руководство по развертыванию PrimakovApp на сервере и управлению проектом

В данном руководстве зафиксированы результаты работы по настройке и развертыванию серверной части **PrimakovApp**, переносу базы данных в Docker, настройке мониторинга здоровья сервиса и организации удобного рабочего процесса разработки без сложных CI/CD конвейеров.

---

## 📋 Параметры сервера и сетевая конфигурация

- **IP-адрес сервера**: `152.234.214.123`
- **ОС**: Ubuntu 22.04 LTS (Jammy)
- **Порт Backend API**: `3000` (напрямую доступен из интернета)
- **Базовый URL для клиентов (Flutter Web / Android / iOS)**: `http://152.234.214.123:3000/api`
- **Эндпоинт проверки здоровья (Healthcheck)**: `http://152.234.214.123:3000/health`
- **СУБД**: PostgreSQL 15 (в изолированном Docker-контейнере с постоянным volume `primakov_postgres_data`)

> [!NOTE]
> **Особенности портов 80 и 443**: порт 443 на прод-сервере занят процессом `xray` (VPN), поэтому Nginx не может его занять. Порты Nginx на хосте задаются в `backend/.env`: `NGINX_HTTP_PORT` (по умолчанию 80) и `NGINX_HTTPS_PORT` (по умолчанию 443). На прод-сервере нужно `NGINX_HTTPS_PORT=9443`, тогда HTTPS доступен как `https://primakov.ddns.net:9443/`. Прямой порт `3000` работает всегда.

---

## 🏗️ Архитектура развертывания (Docker Compose)

Файл конфигурации: [`backend/docker-compose.prod.yml`](../backend/docker-compose.prod.yml)

```mermaid
flowchart TD
    subgraph Client["Клиентские приложения"]
        WEB["Flutter Web (Chrome / Edge)"]
        MOBILE["Flutter Mobile (Android APK / iOS)"]
    end

    subgraph Host["Сервер (152.234.214.123)"]
        PORT["Порт 3000 (Внешний)"]
        
        subgraph DockerNet["Docker Network: primakov_network"]
            BACKEND["primakov-backend (Node.js 20 Express, dist/main.js)"]
            POSTGRES[("primakov-postgres (PostgreSQL 15 Alpine)")]
        end
        
        VOLUME[("Volume: primakov_postgres_data")]
    end

    WEB -->|HTTP REST / CORS| PORT
    MOBILE -->|HTTP REST| PORT
    PORT --> BACKEND
    BACKEND -->|TCP 5432 (Internal)| POSTGRES
    POSTGRES --- VOLUME
```

### Сервисы в Docker:
1. **`primakov-postgres`**:
   - Образ `postgres:15-alpine`.
   - Данные сохраняются в постоянном томе `primakov_postgres_data` (не удаляются при перезапусках контейнеров).
   - Встроенный Healthcheck (`pg_isready -U primakov -d primakovapp`).
   - Доступен локально на сервере (`127.0.0.1:5432`) и внутри сети `primakov_network`.
2. **`primakov-backend`**:
   - Сборка из `backend/Dockerfile` (Node.js 20 multi-stage build).
   - Процесс в контейнере работает от непривилегированного пользователя `node` (uid 1000), не от root; файлы приложения доступны ему только на чтение (backend на диск не пишет).
   - Подключается к `postgres` по внутреннему имени хоста.
   - Запускается только после успешного прохождения проверки здоровья базы данных (`condition: service_healthy`).
   - Наружу проброшен порт `0.0.0.0:3000:3000`. Все порты прод-compose публикуются только на IPv4 (BE-177): IPv6-клиенты видны за docker как один адрес шлюза и делили бы общий лимит запросов. Не добавляйте домену AAAA-запись, пока IPv6 не настроен в docker.

### Логи контейнеров
У всех четырёх сервисов (`postgres`, `backend`, `nginx`, `certbot`) драйвер `json-file` с ротацией: до 5 файлов по 10 МБ, то есть до 50 МБ на контейнер (BE-39). Более старые строки удаляются: если лог нужен для разбора, сохраните его заранее (`docker compose -f docker-compose.prod.yml logs backend > backend.log`). Настройка действует только на пересозданные контейнеры; `up -d` сам пересоздаёт их при первой выкладке, накопленные до этого логи при этом удаляются.

---

## 🔄 Рабочий процесс обновления (Deploy Workflow)

Вместо медленных и падающих внешних CI/CD пайплайнов настроен простой и надежный процесс «Git Push -> Server Pull»:

### 1. На локальном компьютере:
Пишите код, проверяйте тесты и отправляйте в репозиторий:
```bash
git add .
git commit -m "feat: ваша новая фича"
git push origin main
```

### 2. На сервере (обновление в 1 команду):
Подключитесь по SSH и запустите готовый скрипт:
```bash
ssh root@152.234.214.123
cd ~/Primakov_App/backend
./scripts/server/deploy.sh
```

Что делает скрипт [`deploy.sh`](../backend/scripts/server/deploy.sh):
1. Выполняет `git pull origin main`.
2. Пересобирает Docker-образ бэкенда (`docker compose build backend`). Скрипт сборки `scripts/copy-migrations.js` автоматически переносит все `.sql` файлы миграций в директорию `dist/`, поэтому контейнер гарантированно накатывает актуальные схемы БД.
3. Бесшовно перезапускает контейнер (`docker compose up -d`).
4. Очищает временные висячие слои (`docker image prune -f`).
5. Проверяет ответ эндпоинта здоровья `/health`.

> [!IMPORTANT]
> **`JWT_SECRET` должен быть своим.** С заглушкой из `.env.example`, `.env.server.example` или `docs/README.md` сервер не стартует (BE-52). Перед обновлением проверьте `backend/.env` на сервере; новое значение — `openssl rand -hex 32`. После смены секрета всем пользователям нужно войти заново.

> [!IMPORTANT]
> **Рабочий каталог для Docker Compose**: Файл `docker-compose.prod.yml` расположен строго в подкаталоге `backend/`. Все команды управления контейнерами (`build`, `up`, `logs`, `ps`) необходимо выполнять из каталога `~/Primakov_App/backend`.

---

## 🖥️ Веб-панель администратора (Admin Web)

Административная веб-панель (`admin-web`) спроектирована для максимального удобства разработки:

### Локальный запуск (Рекомендуемый для разработки):
Вам **не требуется** собирать статику на сервере. Запустите админку локально:
```powershell
cd admin-web
npm install
npm run dev
```
Панель откроется на `http://localhost:5173` и будет напрямую работать с живой базой данных и API на сервере `http://152.234.214.123:3000`.

### Админка на сервере (Production Web):
Собирать `admin-web` на сервере вручную не нужно: `backend/Dockerfile` собирает её отдельной стадией и кладёт в образ (`/admin-web/dist`), а бэкенд раздаёт её на том же порту. Поэтому сборка идёт с контекстом корня репозитория (`context: ..`, `dockerfile: backend/Dockerfile` в `docker-compose*.yml`, исключения — в корневом `.dockerignore`).

- `http://primakov.ddns.net:3000/` — админка напрямую с бэкенда;
- `http://primakov.ddns.net/` — через Nginx (порт 80).

Собранная админка ходит на относительный `/api` (тот же хост), dev-сервер `vite` — на `http://localhost:3000/api`; адрес можно переопределить `VITE_API_URL` или в `localStorage` (`primakov_api_url`).

### Nginx и HTTPS
`backend/nginx/conf.d/app.conf` содержит только HTTP (порт 80). HTTPS-блок лежит в `backend/nginx/ssl/app-ssl.conf` и включается скриптом `scripts/server/init-ssl.sh` после получения сертификата Let's Encrypt (скрипт копирует его в `conf.d/app-ssl.conf`, файл в `.gitignore`). Раньше HTTPS-блок был в `conf.d` всегда, и без сертификата Nginx не стартовал вовсе — переставал отвечать и порт 80. `deploy.sh` при каждом деплое сам включает HTTPS-блок, если сертификат уже выпущен (`/etc/letsencrypt/renewal/primakov.ddns.net.conf`), и проверяет `:3000/`, `:80/` и `https://` на порту `NGINX_HTTPS_PORT`. Let’s Encrypt проверяет домен только по порту 80, поэтому нестандартный HTTPS-порт выпуску сертификата не мешает. Nginx раз в 6 часов делает `nginx -s reload`, чтобы подхватить продлённый certbot сертификат.

---

## 💻 Локальный запуск Flutter с подключением к серверу

В коде `flutter/lib/config/api_config.dart` по умолчанию настроен URL сервера: `http://152.234.214.123:3000/api`.

### Запуск в браузере Chrome:
```powershell
cd flutter
flutter run -d chrome
```

### Запуск как приложение Windows:
```powershell
cd flutter
flutter run -d windows
```

### Запуск на подключенном смартфоне Android:
```powershell
cd flutter
flutter run
```

---

## 🔑 Учетные записи для тестирования

Сиды создают учётки (`admin@primakov.school`, `ivan.petrov@primakov.school`, `teacher.ivanov@primakov.school` и др.), но миграция `033` отключает у них общеизвестный демо-пароль: войти с ним нельзя. Пароль задаётся сбросом в админке.

**Демо-данные (BE-07b).** Тот же скрипт добавляет меню столовой на 7 дней и расписание классов демо-учеников (`10-А`, `11-А`) на 14 дней, считая от сегодняшнего дня по Москве, — только там, где на дату ещё ничего нет. Три демо-сторис живут 72 часа; повторный запуск продлевает их. Чтобы стенд не пустел, запускайте скрипт перед показом.

**Демо-стенд.** При `DEMO_MODE=true` демо-учётки возвращает скрипт (BE-07a): применяет миграции, создаёт или восстанавливает 6 учёток из `007` (в т.ч. `admin@primakov.school`) с паролем `password123` и возвращает этот пароль учёткам, отключённым `033`. Повторный запуск безопасен; без `DEMO_MODE=true` скрипт завершается с ошибкой и ничего не пишет. Если демо-email занят учёткой с другим id, скрипт откатывается с ошибкой. Если это прежняя демо-учётка, запустите его с ключом `npm run seed:demo -- --use-existing-accounts`: учётка с той же ролью получит демо-пароль, а id, оценки и дедлайны сохранит. При другой роли — ошибка.

```bash
docker compose -f docker-compose.prod.yml exec backend npm run seed:demo   # на сервере
npm run build && npm run seed:demo                                        # локально, из backend/
```

На production-сервере `DEMO_MODE` не задавайте и скрипт не запускайте.

> [!WARNING]
> **Перед обновлением сервера** убедитесь, что хотя бы у одного ADMIN свой пароль. Иначе после `033` в админку не войдёт никто.

> [!CAUTION]
> **Без `DEMO_MODE=true` сервер не стартует**, если у неудалённой учётки (в т.ч. заблокированной) остался демо-пароль `password123` — с любой солью и префиксом `$2a$`/`$2b$`/`$2y$` (BE-08, BE-59). Проверка сравнивает каждый различный хеш через bcrypt, поэтому старт удлиняется: около 20 мс на учётку со своим хешем (оценка). В логе: «В БД есть учётки с демо-паролем…». Смените этим учёткам пароль (сброс в админке или способ ниже) или удалите их.

> [!TIP]
> **Если не может войти ни один администратор**, задайте пароль напрямую в БД (свой, не демонстрационный):
> ```bash
> # 1. Получить bcrypt-хеш своего пароля
> docker exec primakov-backend node -e "require('bcrypt').hash(process.argv[1], 10).then(console.log)" 'ваш_пароль'
>
> # 2. Записать хеш; password_changed_at отзывает старые токены
> cat << 'EOF' | docker exec -i primakov-postgres psql -U primakov -d primakovapp
> UPDATE users SET password_hash = 'хеш_из_шага_1', password_changed_at = NOW() WHERE email = 'нужный_email';
> EOF
> ```

---

## 💾 Резервное копирование и сохранность данных (Бэкапы)

В репозитории подготовлен скрипт горячего резервного копирования [`backend/scripts/server/backup-db.sh`](../backend/scripts/server/backup-db.sh).

### Ручной запуск бэкапа:
```bash
/root/Primakov_App/backend/scripts/server/backup-db.sh
```
- Дамп базы выполняется через `pg_dump` внутри контейнера; имя базы и пользователя берутся из его окружения.
- Загруженные файлы (том `primakov_uploads_data`, музыка историй) сохраняются рядом архивом `primakovapp_uploads_*.tar.gz`; хранятся два последних. Сначала восстанавливайте базу, потом файлы: очистка при запуске сервера стирает старые файлы, на которые в базе нет ссылок. Восстановление файлов: `docker exec -i primakov-backend tar -C /app/uploads -xzf - < архив.tar.gz`.
- При ошибке `pg_dump` скрипт завершается с ошибкой и не оставляет файла; `deploy.sh` вызывает его перед перезапуском и в этом случае останавливает выкладку.
- Файлы дампа доступны только владельцу (в них персональные данные).
- Сжимается алгоритмом gzip (`.sql.gz`).
- Сохраняется в директорию `~/backups/primakov_db/`.
- Автоматически удаляются бэкапы старше 14 дней.

## 🎵 Загрузка файлов (музыка историй, BE-268)

- В `backend/.env` задайте `PUBLIC_BASE_URL` — https-адрес сервера, каким его видят приложения, например `https://primakov.ddns.net:9443`. Без него загрузка отвечает `503`; не https — сервер не запустится.
- Ссылки сохраняются в базе целиком: при смене домена или порта старые треки перестанут играть.
- Файлы лежат в томе `primakov_uploads_data` (`/app/uploads`); nginx принимает до 10 МБ только на `/api/stories/music` и до 5 МБ на `/api/admin/canteen/dishes/photo` (BE-290).

### Настройка автоматического бэкапа каждую ночь:
Выполните на сервере:
```bash
(crontab -l 2>/dev/null; echo "0 3 * * * /root/Primakov_App/backend/scripts/server/backup-db.sh > /dev/null 2>&1") | crontab -
```

---

## 🛠️ Решенные технические инциденты и исправления

В процессе настройки были устранены следующие проблемы:
1. **Конфликт занятых портов**: Порт 3000 и 5432 на хосте освобождены от нативных служб; база данных полностью изолирована внутри Docker.
2. **Перенос данных из нативного PostgreSQL 14 в Docker PostgreSQL 15**:
   - Выполнен чистый экспорт всех таблиц (пользователи, расписания, уроки, рейтинги, столовая, заявки).
   - База восстановлена в Docker Volume `primakov_postgres_data`.
3. **Отсутствующие колонки схемы `users` (Ошибка 401)**:
   - В код модели `PostgresUserRepository` требовались поля `avatar_url` и `two_factor_enabled`.
   - Создана миграция `018_AddAvatarAndTwoFactorToUsers.sql`, колонки успешно добавлены в базу.
4. **CORS и веб-клиент**:
   - В `backend/src/infrastructure/config/cors.ts` добавлена поддержка wildcard `*` в `ALLOWED_ORIGINS` для работы Flutter Web при локальной разработке.
   - **Отменено (BE-02, 2026-12-07):** `*` вместе с `credentials: true` разрешал любому сайту запросы от имени пользователя. Теперь `*` в `ALLOWED_ORIGINS` при `NODE_ENV≠development` — ошибка конфигурации, сервер не стартует. Указывайте адреса явно через запятую. Для локальной разработки (`NODE_ENV=development`) любой `localhost:<порт>` разрешён и так. Запросы без заголовка `Origin` (мобильное приложение) не затрагиваются. Незаданный или пустой `NODE_ENV` считается production (BE-51): локально задавайте `NODE_ENV=development` в `.env`, иначе сервер потребует `ALLOWED_ORIGINS`. То же для любого другого значения, кроме `development` и `test` (`staging`, `Production`): без `ALLOWED_ORIGINS` проверка переменных остановит старт (BE-196). `backend/docker-compose.yml` и `docker-compose.prod.yml` задают `NODE_ENV: production` в `environment`, поэтому `NODE_ENV=development` из скопированного `.env.example` в контейнере не действует (BE-113). При запуске образа без compose (`docker run --env-file`, `-e`) не переопределяйте `NODE_ENV`. Для отклонённого запроса в лог пишется только его origin, без списка разрешённых.
5. **Healthcheck мониторинг**:
   - Добавлены эндпоинты `/health` и `/api/health`, возвращающие статус подключения к базе данных и uptime.
6. **Блокировка DDL представлений PostgreSQL и ошибка `string_to_uuid` в миграциях 028/029**:
   - Ранее представление `active_requests` блокировало изменение типа `room_id` с UUID на `VARCHAR(100)`, что приводило к ошибке сидирования строковых номеров кабинетов (`305-A`).
   - Реализован каскадный сброс (`DROP VIEW ... CASCADE`) перед модификацией схемы и чистое пересоздание представлений в миграциях 028 и 029.
7. **Совместимость с наследованными схемами (`stories.content NOT NULL`)**:
   - Добавлено снятие ограничения NOT NULL (`ALTER TABLE stories ALTER COLUMN content DROP NOT NULL`) и явная передача поля `content` в сидер историй для полной совместимости со всеми версиями базы данных.
