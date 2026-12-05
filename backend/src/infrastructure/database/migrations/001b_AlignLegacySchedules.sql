-- Migration: 001b_AlignLegacySchedules.sql
-- БД, созданная старым init.sql, уже содержит schedules с user_id и без group_id,
-- поэтому 002 (CREATE TABLE IF NOT EXISTS + индекс по group_id) на ней падал.
-- На чистой БД таблицы ещё нет — миграция ничего не делает.
DO $$
BEGIN
  IF to_regclass('schedules') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS group_id VARCHAR(50)';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'schedules' AND column_name = 'user_id'
    ) THEN
      EXECUTE 'UPDATE schedules s SET group_id = u.group_name
               FROM users u
               WHERE s.group_id IS NULL AND s.user_id = u.id AND u.group_name IS NOT NULL';
      EXECUTE 'ALTER TABLE schedules ALTER COLUMN user_id DROP NOT NULL';
    END IF;
  END IF;
END $$;
