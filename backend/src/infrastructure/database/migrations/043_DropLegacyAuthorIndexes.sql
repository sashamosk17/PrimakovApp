-- BE-128: частичные индексы (WHERE deleted_at IS NULL) из старого init.sql есть только на прод-томе и
-- дублируют полные idx_stories_author_fk и idx_announcements_author_fk из 039.
-- Запросов с условием по author_id в backend нет; внешнему ключу на users нужен полный индекс.
-- Повторный запуск безопасен.

DROP INDEX IF EXISTS idx_stories_author;
DROP INDEX IF EXISTS idx_announcements_author;
