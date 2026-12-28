-- BE-297: в какие дни (по Москве) пользователь обращался к API — для графика активности.
-- Сессии для этого не годятся: в них только последнее обращение, а закрытые удаляются.
CREATE TABLE IF NOT EXISTS user_activity_days (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_user_activity_days_day ON user_activity_days(day);

INSERT INTO user_activity_days (user_id, day)
SELECT DISTINCT user_id, (last_active AT TIME ZONE 'Europe/Moscow')::date FROM user_sessions
ON CONFLICT DO NOTHING;
