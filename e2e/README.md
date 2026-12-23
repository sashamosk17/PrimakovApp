# Проверка панели и приложения в браузере

Сценарии открывают панель и веб-сборку приложения рядом и проверяют, что действие в одном клиенте видно в другом. Нужны Node 20+, Flutter и установленный Chrome.

```bash
cd e2e && npm ci
# Сборка приложения (Git Bash). Папка вне проекта: из-за кириллицы в пути Flutter не собирает шейдеры.
# --profile: релизная сборка не принимает http://localhost
cd ../flutter && flutter build web --profile --no-web-resources-cdn --no-wasm-dry-run \
  --dart-define=API_BASE_URL=http://localhost:4174/api --output="$(cygpath -m "$LOCALAPPDATA")/primakov-e2e/app"
cd ../e2e && read -rs E2E_ADMIN_PASSWORD && export E2E_ADMIN_PASSWORD   # ввести пароль, он не показывается
npm test                       # E2E_HEADED=1 — видимый браузер
```

- `E2E_TARGET` — сервер, по умолчанию `https://primakov.ddns.net:9443`. **Прогон меняет данные этого сервера**: перед ним нужна копия базы.
- `tests/links.spec.mjs` — связки «панель ↔ приложение». `tests/screens.spec.mjs` — обход экранов по ролям.
- Записи помечены `UI-TEST`, учётки — `ui-test-*@primakov.school`; сценарии удаляют их за собой. После прогона остаются заявка (выполнена), 1 балл Дому, отметка и выезд, журнал аудита. Упавший сценарий может оставить свою запись.
- `results/` (не в git): `routes.jsonl`, `screens.jsonl`, `problems.jsonl`, снимки. Паролей там нет, кроме возможного временного пароля тестовой учётки на снимке упавшего сценария.
- Темп ограничен 60 запросами в минуту на клиента: лимит сервера — 100.
