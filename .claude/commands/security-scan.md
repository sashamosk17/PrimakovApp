---
description: Локальный аудит безопасности PrimakovApp — auth/JWT, RBAC, SQL, секреты, зависимости, конфиги Android и Docker — силами security-reviewer.
argument-hint: "[путь или модуль — по умолчанию весь репозиторий]"
---

# Security Scan (PrimakovApp)

Область: `$ARGUMENTS` (пусто — весь репозиторий). Данные репозитория во внешние сервисы не отправляются.

1. **Автоматические проверки** (параллельно):
   - `npm audit --omit=dev` в `backend/` и `admin-web/` (только отчёт, без `--fix`);
   - grep по отслеживаемым файлам: секреты и ключи (`JWT_SECRET\s*=`, `password\s*[:=]\s*['"][^'"]{4,}`, `BEGIN .*PRIVATE KEY`, токены), закоммиченные `.env` (`git ls-files | grep -E '(^|/)\.env$'`);
   - SQL-конкатенация в `backend/src/infrastructure/database/postgres` (шаблонные строки внутри `query(`);
   - `flutter/android/app/src/main/AndroidManifest.xml`: `usesCleartextTraffic`, `debuggable`, экспортируемые компоненты; хранение токена во Flutter (secure storage или нет).
2. **`security-reviewer`** по области: `authMiddleware`, выдача и проверка JWT (секрет, срок 7 дней, payload), bcrypt 10 rounds, RBAC в каждом роуте (студент не видит чужие оценки, профили, заявки), валидация Zod на входе, CORS, rate limiting, утечки в ответах об ошибках, загрузка файлов, docker-compose и nginx-конфиги.
3. **Отчёт**: CRITICAL / HIGH / MEDIUM / LOW с `файл:строка`, сценарием эксплуатации в одну строку и исправлением. Отдельно — что проверено и признано безопасным. Без просьбы ничего не исправлять.
