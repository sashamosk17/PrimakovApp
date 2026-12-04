# Security guidance: PrimakovApp

School platform storing personal data of minors (names, birth dates, phones, Telegram, schedules = physical location). Treat any leak of another user's data as HIGH or above.

## Invariants (from AGENTS.md)
- Passwords: bcrypt, 10 rounds, async API (`hash`/`compare`), never returned in any response or log.
- JWT: 7 days, payload `userId`, `email`, `role`; secret only from env, no hardcoded fallback.
- RBAC at middleware level. Identity comes only from `req.user` set by `authMiddleware` — never from `req.query`/`req.body`/params, never a default like `"user-1"`.
- `optionalAuthMiddleware` is acceptable only for genuinely public, non-personal data.
- Ownership checks (BOLA/IDOR): a STUDENT may read/modify only own deadlines, grades, requests, profile contacts. Staff roles: TEACHER, ADMIN, SUPERADMIN. Only SUPERADMIN may create/modify SUPERADMIN accounts.
- SQL only parameterized (`$1..$n`) in `backend/src/infrastructure/database/postgres`.
- Errors: clients get generic messages for 5xx; details go to server logs only.
- Input validated with Zod at the route boundary; list endpoints cap `limit` (≤100).

## Project-specific red flags
- Prefilled credentials or demo login in production UI (`admin-web/src/components/LoginModal.tsx`, `flutter/lib/screens/auth/`).
- Seed accounts or passwords in SQL migrations (migrations run in production).
- Flutter: tokens in `SharedPreferences`, `print` of headers/tokens, cleartext HTTP to the production host.
- admin-web: tokens in `localStorage`, unvalidated URLs (`linkUrl`) — allow only `https://`.
- Editing an already committed migration instead of adding a new one.
