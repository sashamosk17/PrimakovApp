-- BE-166: настройки уведомлений хранились в памяти процесса и терялись при перезапуске.
-- Нет строки — всё включено. Настройки стираются вместе с пользователем.
-- Повторный запуск безопасен.

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  deadline_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  schedule_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  announcement_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
