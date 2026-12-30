-- BE-307: показывать ли телефон и Telegram другим вошедшим пользователям. По умолчанию — нет, в том числе
-- у существующих учёток. Повторный запуск безопасен.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS show_phone BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS show_telegram BOOLEAN NOT NULL DEFAULT FALSE;
