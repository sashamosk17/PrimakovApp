-- BE-176: список уведомлений пользователя. Отправка push от него не зависит (сервис пока не выбран, BE-251).
-- Записи стираются вместе с пользователем, а также по сроку хранения (NOTIFICATION_RETENTION_DAYS).
-- Повторный запуск безопасен.

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(30) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  CONSTRAINT notifications_type_check CHECK (type IN ('DEADLINE_ALERT', 'SCHEDULE_CHANGE', 'LEAVE_DECISION')),
  CONSTRAINT uq_notifications_user_dedupe UNIQUE (user_id, dedupe_key)
);

COMMENT ON COLUMN notifications.data IS 'Ссылка на сущность и поля для экрана; без контактов, причин и ФИО других людей';
COMMENT ON COLUMN notifications.dedupe_key IS 'Повторная запись о том же событии не создаётся; NULL — без проверки на дубли';

-- Страницы списка: новые сначала
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC, id DESC);
-- Число непрочитанных и «прочитать все»
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id) WHERE read_at IS NULL;
-- Очистка по сроку хранения
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at);
