-- ACC-01: жизненный цикл пароля корпоративной учётки.
-- must_change_password     — пароль выдан администрацией, при входе его нужно сменить;
-- password_changed_at      — последняя смена/сброс пароля, токены, выданные до неё, отзываются;
-- temp_password_expires_at — срок действия временного пароля.
-- Существующие учётки не меняются: флаг FALSE, password_changed_at NULL (текущие токены остаются валидными).
-- Перевести учётку в режим обязательной смены — через сброс пароля в админке.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS temp_password_expires_at TIMESTAMPTZ;
