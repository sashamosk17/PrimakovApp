-- BE-302: дедлайн без срока. NULL — срок не задан; такие строки идут в списке последними.
-- Повторный запуск безопасен.
ALTER TABLE deadlines ALTER COLUMN due_date DROP NOT NULL;
