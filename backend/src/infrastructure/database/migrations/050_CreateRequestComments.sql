-- BE-131: история комментариев заявки. Раньше новый текст в requests.notes стирал прежний.
-- requests.notes остаётся последним комментарием: его читают старые APK и admin-web.
-- Автор и точное время старых заметок неизвестны: author_id = NULL, время — последнее изменение заявки.
-- Повторный запуск безопасен: заявки, у которых история уже есть, пропускаются.

CREATE TABLE IF NOT EXISTS request_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_request_comments_request ON request_comments (request_id, created_at, id);
-- Без него ON DELETE SET NULL просматривает всю таблицу при удалении пользователя (BE-70)
CREATE INDEX IF NOT EXISTS idx_request_comments_author ON request_comments (author_id);

INSERT INTO request_comments (request_id, text, created_at)
SELECT r.id, r.notes, r.updated_at
FROM requests r
WHERE r.notes ~ '[^[:space:]]'
  AND NOT EXISTS (SELECT 1 FROM request_comments c WHERE c.request_id = r.id);
