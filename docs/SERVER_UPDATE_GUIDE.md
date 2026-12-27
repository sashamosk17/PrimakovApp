# 🚀 Инструкция по обновлению сервера PrimakovApp и подгрузке данных (v0.5.8)

Данный документ содержит пошаговую инструкцию по накатыванию последних изменений, автоматическому применению миграций базы данных PostgreSQL, сидированию синтетических данных и перезапуску сервисов на сервере.

---

## 📌 Параметры сервера
- **Хост**: `152.234.214.123`
- **Пользователь**: `root`
- **Порт API**: `3000` (`http://152.234.214.123:3000/api`)
- **Healthcheck**: `http://152.234.214.123:3000/health`
- **Каталог проекта**: `/root/Primakov_App/backend`

---

## ⚡ Быстрое обновление (1 команда на сервере)

### Шаг 1. Локально зафиксировать и запушить изменения в Git
> [!IMPORTANT]
> В соответствии с регламентом `AGENTS.md` агент **НИКОГДА** не делает `git push` без явного подтверждения пользователя.
> Выполните пуш с локального терминала:
```bash
git add .
git commit -m "feat(v0.5.8): automation engine, real synthetic data and complete unmocking"
git push origin main
```

---

### Шаг 2. Подключение к серверу и запуск деплоя
Подключитесь по SSH к серверу:
```bash
ssh root@152.234.214.123
```

Запустите встроенный скрипт обновления:
```bash
cd /root/Primakov_App/backend
./scripts/server/deploy.sh
```

---

## 🔍 Что делает автоматический процесс на сервере

1. `git pull origin main` — затягивает свежий код, новые схемы миграций (`028_CreateServiceRequestsTable.sql`, `029_SeedComprehensiveSyntheticData.sql`), обновленный раннер миграций и логику воркеров.
   - Затем, до сборки и перезапуска, `scripts/server/backup-db.sh` делает дамп базы в `~/backups/primakov_db/`. Если дамп не удался, выкладка останавливается (пропуск только на первой установке, когда контейнера БД ещё нет).
2. `docker compose -f docker-compose.prod.yml build backend` — пересобирает образ бэкенда.
   - Скрипт `scripts/copy-migrations.js` автоматически копирует все SQL-миграции (сейчас 51) в каталог `dist/infrastructure/database/migrations`.
3. `docker compose -f docker-compose.prod.yml up -d --remove-orphans` — бесшовно перезапускает контейнер `primakov-backend`.
   - Первая выкладка после BE-133: сеть `primakov_network` получила подсеть `172.30.0.0/24`, nginx — адрес `172.30.0.10` (backend доверяет `X-Forwarded-For` только ему, `TRUST_PROXY_IPS`). Существующую сеть compose не перенастраивает: один раз выполните `docker compose -f docker-compose.prod.yml down` (без `-v` — иначе удалится том БД), затем `up -d`. Заранее проверьте, что подсеть свободна: `ip route | grep 172.30.` и `docker network inspect $(docker network ls -q) | grep Subnet` не показывают пересечений с `172.30.0.0/24`.
4. **Автоматическое применение миграций**:
   - При старте `dist/main.js` запускает `migrationRunner.ts`.
   - Система проверяет таблицу `migrations` в PostgreSQL.
   - Накатываются миграции `028` (таблица заявок `requests`) и `029` (комплексное сидирование расписаний на 14 дней, оценок, меню столовой, заявок, рейтингов, статусов пансиона).
   - Благодаря обновленному парсеру `splitSqlStatements` блоки `DO $$` в миграциях отрабатывают без синтаксических ошибок.
5. **Запуск фоновых воркеров**:
   - `DeadlineNotificationWorker` — уведомления о дедлайнах за 24ч и 2ч: запись в список пользователя (`notifications`, BE-176) и push (пока заглушка).
   - `DataRetentionWorker` удаляет и уведомления старше `NOTIFICATION_RETENTION_DAYS` дней (по умолчанию 90; не целое положительное число останавливает старт).
   - `ServiceDeskSLAWorker` — автомаршрутизация и контроль SLA заявок (эскалация просроченных). Просрочка пишется в аудит как `SLA_BREACH_DETECTED` с `details.source: "SYSTEM"`, IP не заполняется (записи, сделанные до BE-63, содержат `127.0.0.1`). Заголовок заявки не копируется, в нём бывают ФИО (BE-121): заявка находится по `entityId`. Записи, сделанные до BE-121, хранят `details.title` до конца срока хранения аудита.
   - `BoardingCurfewWorker` — каждые 5 минут, но нарушения фиксирует только в окне комендантского часа 21:30–07:00 по `Europe/Moscow` (не зависит от часового пояса сервера). На каждого ученика пишется не больше одной записи `BOARDING_CURFEW_VIOLATION` за ночь; кто уже записан, воркер берёт из журнала аудита, поэтому перезапуск контейнера ночью повторной записи не даёт (не покрыт только тик двух экземпляров в один и тот же момент). Если журнал не читается, тик ничего не пишет и повторяет попытку через 5 минут. В записи нет ФИО, класса и комнаты: в `details` только `studentId`, `detectedAt` и `source: "SYSTEM"`, IP не заполняется. В комендантский час засчитываются только отметки с 20:00 этого вечера (`BOARDING_EVENING_CHECK_IN_FROM`, BE-137): кто отметился лишь утром или днём, с 21:30 числится `ABSENT` и попадает в нарушения. Днём статус в реестре пансиона берётся из отметок после последнего подъёма (07:00 МСК): вчерашняя отметка не считается, поэтому до первой отметки за день ученик числится `ABSENT`, а доля присутствующих на дашборде по утрам низкая.
   - `LeaveRequestExpiryWorker` — при старте и каждые 15 минут отклоняет нерешённые заявки на выезд, у которых прошла дата возвращения (`PENDING` → `REJECTED`, BE-219) и досылает уведомления о решениях, которые не сохранились из-за сбоя БД (BE-257). Каждое закрытие пишется в аудит с `reason: "EXPIRED"`, без ученика и дат.
   - `DataRetentionWorker` — при старте и затем раз в сутки удаляет записи `audit_logs` (вместе с IP) старше `AUDIT_RETENTION_DAYS` дней (по умолчанию 365; не целое положительное число останавливает старт). Удаление окончательное: если журнал нужен дольше, увеличьте срок до выкладки. Первый запуск на сервере сразу удалит накопленные записи старше срока. Тем же воркером удаляются отзывы об учителях (`ratings`), созданные раньше `REVIEW_RETENTION_DAYS` дней (по умолчанию 730; модерация и повторная оценка срок не продлевают). Учётки, удалённые больше `DELETED_USER_RETENTION_DAYS` дней назад (по умолчанию 30), стираются из `users` окончательно: вместе с ними удаляются их оценки, дедлайны, чекины, выезды, отзывы. Объявления, сторис, заявки с историей, баллы Домов и записи аудита остаются без ссылки на пользователя (миграции `034`, `052`) и обезличиваются в той же транзакции (BE-68): стираются тексты и аудитория созданных им заявок, его комментарии, причина начисления ему баллов, `details` и IP в аудите о нём и о его действиях. Это необратимо.
6. **Остановка сервера** (`SIGTERM` при `up -d`, `restart`, `down`): пул БД закрывается последним — после идущих тиков `LeaveRequestExpiryWorker`, `ServiceDeskSLAWorker`, `BoardingCurfewWorker` и `DeadlineNotificationWorker` (BE-237), HTTP-запросов и записей аудита (BE-226). На всё отведено 8 секунд, потому что через 10 секунд Docker убивает контейнер. Если срок вышел, процесс завершается с кодом 1, а в логе остаётся строка `Shutdown did not finish in 8000 ms, mutating requests or audit records still pending: N`. Импорт 200 учёток может не уложиться в этот срок (замер: 4–5 с, при одном потоке bcrypt — 16–20 с): он обрывается посередине, уже созданные учётки остаются и есть в журнале (BE-238), но их временные пароли администратор не получит — таким учёткам нужно сбросить пароль. Поэтому не перезапускайте сервер во время импорта.

---

## 🧪 Проверка успешности подгрузки данных на сервере

### 1. Проверка логов контейнера:
```bash
docker compose -f docker-compose.prod.yml logs --tail=100 backend
```
Вы должны увидеть:
```text
Running database migrations...
  → Running 028_CreateServiceRequestsTable.sql...
  ✓ 028_CreateServiceRequestsTable.sql completed
  → Running 029_SeedComprehensiveSyntheticData.sql...
  ✓ 029_SeedComprehensiveSyntheticData.sql completed
✓ Successfully executed migration(s)
Creating repository instances...
ServiceDeskSLAWorker started
BoardingCurfewWorker started
Server is running on port 3000
```

### 2. Проверка здоровья (Healthcheck):
```bash
curl http://127.0.0.1:3000/health
```
Ожидаемый ответ:
```json
{"status":"ok","database":"connected","timestamp":"..."}
```

### 3. Проверка таблиц в PostgreSQL через Docker:
> [!NOTE]
> Системный пользователь базы данных в Docker Compose — **`primakov`** (не `postgres`). База данных: `primakovapp` (или `primakov_db` в зависимости от конфигурации `.env`).
```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT COUNT(*) FROM schedules;"
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT COUNT(*) FROM lessons;"
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT COUNT(*) FROM requests;"
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT COUNT(*) FROM canteen_menu;"
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT COUNT(*) FROM stories;"
```

---

## 🌐 Обновление веб-админки (Admin Web)

На сервере отдельная сборка не нужна: `deploy.sh` (`docker compose -f docker-compose.prod.yml build backend`) собирает `admin-web` внутри образа бэкенда, и админка открывается на `http://primakov.ddns.net:3000/` и через Nginx на `http://primakov.ddns.net/`. В конце `deploy.sh` проверяет, что оба адреса отвечают `200`.

Если вы запускаете веб-панель локально:
```bash
cd admin-web
npm run dev
```
Она откроется на `http://localhost:5173` и будет сразу получать все живые данные с сервера `http://152.234.214.123:3000/api`.

---

## 🛠️ Типовые проблемы и их устранение (Troubleshooting)

### 1. Ошибка запуска Nginx: `failed to bind host port 0.0.0.0:443/tcp: address already in use`
**Причина**: Порт 443 (HTTPS) или 80 (HTTP) уже занят на самом сервере фоновым процессом (системный Apache/Nginx) или зависшим `docker-proxy`.

**Решение**:
```bash
# 1. Посмотреть, какой процесс занимает порт 443:
ss -tulpn | grep :443
# или
lsof -i :443

# 2. Если 443 держит xray (VPN) или другой нужный сервис — не останавливаем его, а переносим HTTPS Nginx на другой порт:
echo NGINX_HTTPS_PORT=9443 >> .env   # 8443 снаружи недоступен (сеть хостинга не пропускает)

# 3. Если порт занят нативным системным Nginx или Apache — останавливаем и отключаем:
systemctl stop nginx 2>/dev/null || true
systemctl disable nginx 2>/dev/null || true
systemctl stop apache2 2>/dev/null || true
systemctl disable apache2 2>/dev/null || true

# 4. Если порт держит зависший docker-proxy:
systemctl restart docker

# 5. Перезапустить контейнеры:
cd /root/Primakov_App/backend
docker compose -f docker-compose.prod.yml up -d
```

### 2. Ошибка при подключении к БД: `FATAL: role "postgres" does not exist`
**Причина**: В контейнере `primakov-postgres` суперпользователь создан с именем `primakov` (параметр `POSTGRES_USER` в `docker-compose.prod.yml`).

**Решение**:
Всегда передавайте `-U primakov` вместо `-U postgres`:
```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp
```

### 3. Ошибки миграций схемы (`string_to_uuid`, `not-null constraint` и др.)
Благодаря самовосстанавливающейся секции 0 в миграции `029_SeedComprehensiveSyntheticData.sql` и парсеру `migrationRunner.ts`:
- Зависимые представления (`active_requests`, `active_announcements`, `active_stories`) каскадно сбрасываются перед модификацией типов и восстанавливаются после.
- Колонки `room_id`, `category`, `content` безопасно приводятся к нужным типам без блокировок.
- Если миграция падает, раннер выводит в лог точный номер оператора и сниппет SQL:
```bash
docker compose -f docker-compose.prod.yml logs --tail=50 backend
```

### 4. Backend не стартует: `Migration lock is still held by another process`
Миграции выполняет один процесс, остальные ждут его до 2 минут и потом завершаются с ошибкой. Посмотрите, кто держит блокировку:
```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U primakov -d primakovapp -c "SELECT a.pid, a.client_addr, a.state, a.query_start, left(a.query, 80) AS query FROM pg_locks l JOIN pg_stat_activity a USING (pid) WHERE l.locktype = 'advisory' AND l.objid = 123456789 AND l.granted;"
```
Если миграции ещё идут (второй backend, ручной запуск) — дождитесь их. Если процесса уже нет, а соединение осталось — закройте его: `SELECT pg_terminate_backend(<pid>);`.

---

## 🚨 Ручное применение миграций (если потребуется отдельно)

Если контейнер уже запущен, а вы хотите применить миграции вручную без перезапуска:
```bash
# Через Node.js скрипт внутри контейнера:
docker compose -f docker-compose.prod.yml exec backend node -e "
  const { createDatabasePool } = require('./dist/infrastructure/config/database');
  const { runMigrations } = require('./dist/infrastructure/database/migrations/migrationRunner');
  createDatabasePool().then(pool => runMigrations(pool).then(() => process.exit(0)));
"

# Либо напрямую через psql в контейнере базы данных:
cat /root/Primakov_App/backend/src/infrastructure/database/migrations/028_CreateServiceRequestsTable.sql | docker compose -f docker-compose.prod.yml exec -T postgres psql -U primakov -d primakovapp
cat /root/Primakov_App/backend/src/infrastructure/database/migrations/029_SeedComprehensiveSyntheticData.sql | docker compose -f docker-compose.prod.yml exec -T postgres psql -U primakov -d primakovapp
```


## Демо-данные на сервере

Только пока на сервере демо-данные (`DEMO_MODE=true`):

```bash
cd /root/Primakov_App/backend
docker compose -f docker-compose.prod.yml exec backend npm run seed:demo -- --use-existing-accounts
```

Ключ `--use-existing-accounts` нужен этому серверу: его демо-учётки заведены раньше сидов и имеют другие id.

После команды у `admin@primakov.school` снова общеизвестный пароль. Сервер открыт в интернет, поэтому сразу войдите в панель и смените его. Повторный запуск вернёт демо-пароль.
