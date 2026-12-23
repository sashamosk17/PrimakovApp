-- BE-164: настоящие сессии. id — jti токена, выданного при входе или смене пароля.
-- IP не хранится; device и platform — готовые подписи из известных значений User-Agent, не сам заголовок.
-- Токены, выданные раньше, jti не содержат и действуют до истечения. Повторный запуск безопасен.

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device VARCHAR(100) NOT NULL,
  platform VARCHAR(20) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  last_active TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

-- Список и завершение сессий пользователя, каскадное удаление учётки
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);
