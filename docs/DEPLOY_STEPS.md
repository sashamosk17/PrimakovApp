# Выкладка ветки `fix/frontend-audit` на сервер

Пошаговая инструкция для ближайшей выкладки (составлена 2026-12-23). Полный список предупреждений — раздел «Перед выкладкой» в [backlog.md](backlog.md), общее описание сервера — [SERVER_UPDATE_GUIDE.md](SERVER_UPDATE_GUIDE.md).

Общий список дел с текущим статусом — [NEXT_STEPS.md](NEXT_STEPS.md).

Главное:

- Сервер берёт код из `main`. Команды части 2 запускайте только после слияния PR.
- Вводите блоки по одному. Результат не такой, как описано, — остановитесь.
- Миграции необратимо меняют данные. Без свежей копии базы не продолжайте.

## Часть 1. На своём компьютере

### 1.1. Задание для Codex

- [ ] Передать Codex:

```text
Сделай AW-14 из docs/backlog.md (ветка fix/frontend-audit) в своей ветке fix/frontend-audit-completion и закоммить.
```

Без AW-14 панель покажет 0 или 1 просмотр у сторис. FL-21 можно сделать позже: до нового APK в приложении не будет работать только смена фото профиля.

### 1.2. Слияние ветки Codex

- [ ] Ветка `fix/frontend-audit-completion` влита в `fix/frontend-audit`, проверки прошли, результат запушен.

На 2026-12-23 конфликтуют три файла: `README.md`, `docs/backlog.md`, `docs/frontend.md`.

### 1.3. PR в `main`

- [ ] Открыть <https://github.com/sashamosk17/PrimakovApp/compare/main...fix/frontend-audit>
- [ ] Нажать **Create pull request**, дождаться зелёных проверок, нажать **Merge pull request**.

## Часть 2. На сервере

### 2.1. Вход и проверка

```bash
ssh root@152.234.214.123
cd /root/Primakov_App/backend
git branch --show-current
git status --short
ip route | grep 172.30.
```

- [ ] Ветка — `main`.
- [ ] `git status --short` ничего не вывел: на сервере нет своих правок.
- [ ] `ip route` ничего не вывел или показал только сеть `primakov_network`. Другая сеть — остановитесь: адреса пересекутся.

### 2.2. Новый код и копия базы

```bash
git rev-parse HEAD > ~/primakov-prev-commit
git pull origin main
bash scripts/server/backup-db.sh
```

- [ ] Есть строка «Бэкап успешно сохранен». **Без неё дальше не идите.**

Копия лежит в `~/backups/primakov_db/`, в `~/primakov-prev-commit` — прежняя версия кода на случай отката.

### 2.3. Настройки

```bash
cp .env ~/env-backup
grep -E '^(DEMO_MODE|NODE_ENV|ALLOWED_ORIGINS|CAMPUS_|NGINX_)' .env
grep -cE '^JWT_SECRET=.?(super_secret|your_very_long)' .env
nano .env
```

- [ ] Вторая команда `grep` вывела `0`. Если `1`, выполните `openssl rand -hex 32` и вставьте результат в `JWT_SECRET`; всем придётся войти заново.
- [ ] `DEMO_MODE=true` — только пока на сервере демо-данные. С реальными пользователями так нельзя.
- [ ] `NODE_ENV` не равен `development`.
- [ ] В `ALLOWED_ORIGINS` через запятую есть все адреса панели, включая `https://primakov.ddns.net:9443` и `http://152.234.214.123:3000`.
- [ ] `CAMPUS_LATITUDE`, `CAMPUS_LONGITUDE`, `CAMPUS_RADIUS_METERS` заданы все три или ни одной. Радиус — от 1 до 10000 метров. Без них отметки в пансионе работают, но без пометки о месте.

Сохранить в `nano`: `Ctrl+O`, `Enter`. Выйти: `Ctrl+X`.

### 2.4. Сборка

Сайт в это время продолжает работать.

```bash
docker compose -f docker-compose.prod.yml build backend
```

- [ ] Сборка закончилась без ошибок.

### 2.5. Перезапуск

Сайт ненадолго отключится.

```bash
docker compose -f docker-compose.prod.yml down
./scripts/server/deploy.sh
```

**Не добавляйте к `down` ключ `-v`: он удалит базу.** `down` нужен один раз, чтобы пересоздалась сеть контейнеров.

Сообщение «бэкап пропущен» здесь нормально: контейнер базы остановлен, а копия сделана в шаге 2.2.

- [ ] Есть строка «Развертывание успешно завершено».

Если скрипт написал, что бэкенд не ответил за 30 секунд, подождите две минуты: первый запуск с миграциями может идти дольше. Затем проверьте:

```bash
curl http://127.0.0.1:3000/health
docker compose -f docker-compose.prod.yml logs --tail=50 backend
```

### 2.6. Демо-учётки

```bash
docker compose -f docker-compose.prod.yml exec backend npm run seed:demo -- --use-existing-accounts
```

Ключ нужен этому серверу: его демо-учётки заведены раньше сидов и имеют другие id.

После команды у `admin@primakov.school` общеизвестный пароль `password123`. Сервер открыт в интернет, поэтому сразу войдите в панель и смените его. Повторный запуск вернёт демо-пароль.

- [ ] Есть строка «Демо-учёток: …».

### 2.7. Проверка в браузере

- [ ] <https://primakov.ddns.net:9443> открывается.
- [ ] Вход под ADMIN и под STAFF работает.
- [ ] Сторис, заявки и столовая загружаются.
- [ ] Старое приложение на телефоне входит и показывает расписание.

## Если что-то сломалось

Сначала сохраните логи и разберитесь в причине:

```bash
docker compose -f docker-compose.prod.yml logs --tail=200 backend > ~/deploy-error.log
tail -50 ~/deploy-error.log
```

Частые причины, когда backend не стартует:

| В логе | Что делать |
| --- | --- |
| `JWT_SECRET is a public placeholder` | Задать свой секрет (шаг 2.3) |
| `DEMO_MODE must be "true" or "false"` | Исправить значение в `.env` |
| `CAMPUS_…` | Задать все три значения или убрать все три |
| Учётки с паролем `password123` | На демо-сервере — `DEMO_MODE=true` |

После правки `.env`:

```bash
docker compose -f docker-compose.prod.yml up -d
```

### Полный откат

Эти команды на сервере не проверялись. Они заменяют текущую базу копией из шага 2.2: всё, что записано после неё, пропадёт.

```bash
cd /root/Primakov_App/backend
ls -t ~/backups/primakov_db/ | head -3
```

Подставьте имя файла копии, сделанной в шаге 2.2, вместо `ИМЯ_ФАЙЛА`:

```bash
BACKUP=~/backups/primakov_db/ИМЯ_ФАЙЛА
gunzip -t "$BACKUP" && echo "копия цела"
```

Только если напечатано «копия цела»:

```bash
docker compose -f docker-compose.prod.yml stop backend
docker exec primakov-postgres sh -c 'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
gunzip -c "$BACKUP" | docker exec -i primakov-postgres sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
git checkout "$(cat ~/primakov-prev-commit)"
docker compose -f docker-compose.prod.yml up -d --build
```

Перед следующей выкладкой верните ветку: `git checkout main`.
