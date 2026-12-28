-- Английские заголовок и текст объявления (BE-276). NULL — перевода нет, клиент показывает русский.
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS title_en VARCHAR(255);
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS content_en TEXT;
