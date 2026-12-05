-- Migration: 010a_AlignLegacySchemaForSeeds.sql
-- Миграции 001–010 создают таблицы в урезанном виде, а сиды 011+ и Postgres-репозитории
-- рассчитаны на схему старого init.sql. Без init.sql чистая БД падала на 011_SeedStories.
-- Здесь недостающие колонки добавляются идемпотентно (ADD COLUMN IF NOT EXISTS),
-- поэтому на прод-БД, где init.sql уже применялся, миграция ничего не ломает.

-- stories: author_id/content/deleted_at пишут сиды 011, 017, 029 и PostgresStoryRepository
ALTER TABLE stories ADD COLUMN IF NOT EXISTS author_id UUID;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS content TEXT;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'stories' AND column_name = 'author'
  ) THEN
    -- Репозиторий пишет только author_id; текстовое поле author из 006 не обязательно
    EXECUTE 'ALTER TABLE stories ALTER COLUMN author DROP NOT NULL';
  END IF;
END $$;

-- announcements: 014 переносит дату из published_at, которого нет ни в 005, ни в init.sql
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- lessons: init.sql хранит этаж в room_floor (NOT NULL) и не имеет updated_at,
-- а сид 029 и PostgresScheduleRepository пишут floor/updated_at
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS floor INTEGER;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'lessons' AND column_name = 'room_floor'
  ) THEN
    EXECUTE 'UPDATE lessons SET floor = room_floor WHERE floor IS NULL';
    EXECUTE 'ALTER TABLE lessons ALTER COLUMN room_floor DROP NOT NULL';
  END IF;
END $$;
