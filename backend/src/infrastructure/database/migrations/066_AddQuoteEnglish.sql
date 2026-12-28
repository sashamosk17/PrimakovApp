-- Английские цитата и автор «Мысли дня» (BE-283). NULL — перевода нет, клиент показывает русский.
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS text_en VARCHAR(500);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS author_en VARCHAR(120);
