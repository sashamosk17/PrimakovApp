-- Migration: 031_AlignRoomsAndSchedules.sql
-- Приводит схему к виду, который ожидают PostgresRoomRepository и PostgresScheduleRepository,
-- одинаково для двух исходных состояний:
--   1) чистая БД, созданная только миграциями 001–030 (нет таблицы rooms);
--   2) прод-БД, созданная старым init.sql (rooms есть, schedules.user_id вместо group_id,
--      lessons.room_floor вместо floor).
-- Миграция идемпотентна и не удаляет данные.

-- ---------------------------------------------------------------------------
-- 1. Справочник аудиторий
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100),
  building VARCHAR(20) NOT NULL,
  floor INTEGER NOT NULL,
  capacity INTEGER,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rooms_building_floor ON rooms(building, floor);
CREATE INDEX IF NOT EXISTS idx_rooms_active ON rooms(is_active) WHERE is_active = true;

-- Базовые аудитории (те же, что в расписании из сида 029) — только если справочник пуст
INSERT INTO rooms (number, name, building, floor, capacity)
SELECT v.number, v.name, v.building, v.floor, v.capacity
FROM (VALUES
  ('101', 'Актовый зал', 'A', 1, 200),
  ('201', 'Кабинет русского языка и литературы', 'A', 2, 30),
  ('202', 'Кабинет английского языка', 'A', 2, 20),
  ('303', 'Кабинет истории и обществознания', 'A', 3, 30),
  ('305', 'Кабинет математики', 'A', 3, 30),
  ('404', 'Кабинет физики', 'A', 4, 28),
  ('501', 'Кабинет информатики', 'A', 5, 24)
) AS v(number, name, building, floor, capacity)
WHERE NOT EXISTS (SELECT 1 FROM rooms);

-- ---------------------------------------------------------------------------
-- 2. Расписания хранятся по классу: schedules.group_id
-- ---------------------------------------------------------------------------
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS group_id VARCHAR(50);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'schedules' AND column_name = 'user_id'
  ) THEN
    -- Расписания из init.sql были привязаны к ученику: переносим его класс
    EXECUTE 'UPDATE schedules s SET group_id = u.group_name
             FROM users u
             WHERE s.group_id IS NULL AND s.user_id = u.id AND u.group_name IS NOT NULL';
    EXECUTE 'UPDATE schedules SET group_id = user_id::text WHERE group_id IS NULL AND user_id IS NOT NULL';
    EXECUTE 'ALTER TABLE schedules ALTER COLUMN user_id DROP NOT NULL';
    -- Расписание теперь общее для класса: удаление ученика не должно каскадно стирать его
    EXECUTE 'UPDATE schedules SET user_id = NULL WHERE group_id IS NOT NULL AND user_id IS NOT NULL';
  END IF;
END $$;

-- Строки без класса и без владельца (ручные правки на проде) не теряем, а помечаем,
-- иначе SET NOT NULL уронит миграцию и старт backend
UPDATE schedules SET group_id = '__unassigned__' WHERE group_id IS NULL;
ALTER TABLE schedules ALTER COLUMN group_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_schedules_group_date ON schedules(group_id, date);

-- ---------------------------------------------------------------------------
-- 3. Уроки: колонки, которые пишут репозиторий и сид 029
-- ---------------------------------------------------------------------------
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS floor INTEGER;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS homework_description TEXT;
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
