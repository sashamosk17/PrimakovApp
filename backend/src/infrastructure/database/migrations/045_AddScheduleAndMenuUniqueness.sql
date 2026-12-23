-- BE-171: двойной клик создавал второе расписание класса на день и второе меню на приём пищи.
-- Дубли объединяются, дальше их не допускают уникальные индексы.
--
-- Расписания: остаётся строка, которую приложение показывает сейчас (updated_at DESC, id — как в
-- getScheduleByDate). Полностью одинаковый урок не задваивается. Остальные уроки дублей переносятся,
-- только если их время свободно: иначе класс увидел бы два урока в одном слоте. Приоритет — у более
-- свежего дубля. Пересекающиеся уроки и уроки с неразбираемым временем уходят в lessons_archive.
-- Меню: остаётся активное, среди них — обновлённое позже; к нему переносятся блюда остальных
-- активных (ученики и так видели их все). Одинаковые блюда не задваиваются, порядок показа не сравнивается.
-- Скрытое меню рядом с активным не сливается: его блюда стали бы видны ученикам. Оно уходит
-- целиком в canteen_menu_archive. Если все меню скрыты, они объединяются и остаются скрытыми.

-- Между слиянием и созданием индексов новые дубли появиться не должны
LOCK TABLE schedules, lessons, canteen_menu, menu_items IN SHARE ROW EXCLUSIVE MODE;

-- ---------------------------------------------------------------------------
-- 1. Расписания
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lessons_archive (
  id UUID PRIMARY KEY,
  kept_schedule_id UUID NOT NULL,
  group_id VARCHAR(50) NOT NULL,
  date DATE NOT NULL,
  lesson JSONB NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE lessons_archive IS 'Уроки дублей расписаний, не поместившиеся при слиянии миграцией 045; приложение таблицу не читает';

CREATE TEMP TABLE schedule_merge ON COMMIT DROP AS
SELECT id, keep_id, group_id, date, priority
  FROM (SELECT id, group_id, date,
               first_value(id) OVER slot AS keep_id,
               row_number() OVER slot AS priority
          FROM schedules
        WINDOW slot AS (PARTITION BY group_id, date ORDER BY updated_at DESC, id)) s
 WHERE id <> keep_id;

-- Сравниваем строку целиком, кроме служебных полей: так учтены и колонки старого init.sql (room_id).
-- room_floor старой схемы не сравниваем: приложение пишет этаж в floor, и у пересохранённых строк он пуст
DELETE FROM lessons
 WHERE id IN (
   SELECT id
     FROM (SELECT l.id, m.keep_id,
                  row_number() OVER (
                    PARTITION BY COALESCE(m.keep_id, l.schedule_id),
                                 to_jsonb(l) - ARRAY['id', 'schedule_id', 'created_at', 'updated_at', 'room_floor']
                    ORDER BY m.priority NULLS FIRST, l.created_at, l.id) AS copy_no
             FROM lessons l
             LEFT JOIN schedule_merge m ON m.id = l.schedule_id) ranked
    WHERE keep_id IS NOT NULL AND copy_no > 1);

-- Время урока — VARCHAR на чистой схеме и TIME на старой; неразбираемое значение даёт NULL
CREATE FUNCTION pg_temp.lesson_time(value TEXT) RETURNS TIME LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE WHEN value ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN value::time END
$fn$;

-- По одному: каждый перенесённый урок занимает время для следующих
DO $$
DECLARE
  moving RECORD;
BEGIN
  FOR moving IN
    SELECT l.id, m.keep_id, m.group_id, m.date, to_jsonb(l) AS lesson,
           pg_temp.lesson_time(l.start_time::text) AS starts,
           pg_temp.lesson_time(l.end_time::text) AS ends
      FROM lessons l
      JOIN schedule_merge m ON m.id = l.schedule_id
     ORDER BY m.keep_id, m.priority, starts, l.id
  LOOP
    IF moving.starts IS NULL OR moving.ends IS NULL OR EXISTS (
      SELECT 1 FROM lessons k
       WHERE k.schedule_id = moving.keep_id
         AND pg_temp.lesson_time(k.start_time::text) < moving.ends
         AND pg_temp.lesson_time(k.end_time::text) > moving.starts
    ) THEN
      INSERT INTO lessons_archive (id, kept_schedule_id, group_id, date, lesson)
      VALUES (moving.id, moving.keep_id, moving.group_id, moving.date, moving.lesson);
      DELETE FROM lessons WHERE id = moving.id;
    ELSE
      UPDATE lessons SET schedule_id = moving.keep_id WHERE id = moving.id;
    END IF;
  END LOOP;
END $$;
DROP FUNCTION pg_temp.lesson_time(TEXT);

DELETE FROM schedules s USING schedule_merge m WHERE s.id = m.id;

-- ---------------------------------------------------------------------------
-- 2. Меню столовой
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS canteen_menu_archive (
  id UUID PRIMARY KEY,
  kept_menu_id UUID NOT NULL,
  date DATE NOT NULL,
  meal_type VARCHAR(20) NOT NULL,
  items JSONB NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE canteen_menu_archive IS 'Скрытые дубли меню, убранные миграцией 045; приложение таблицу не читает';

CREATE TEMP TABLE menu_merge ON COMMIT DROP AS
SELECT id, keep_id, date, meal_type, (keep_active AND NOT active) AS to_archive
  FROM (SELECT id, date, meal_type, COALESCE(is_active, false) AS active,
               first_value(id) OVER slot AS keep_id,
               first_value(COALESCE(is_active, false)) OVER slot AS keep_active
          FROM canteen_menu
        WINDOW slot AS (PARTITION BY date, meal_type
                        ORDER BY COALESCE(is_active, false) DESC, updated_at DESC NULLS LAST, id)) c
 WHERE id <> keep_id;

INSERT INTO canteen_menu_archive (id, kept_menu_id, date, meal_type, items)
SELECT m.id, m.keep_id, m.date, m.meal_type,
       COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.display_order, i.id)
                   FROM menu_items i WHERE i.menu_id = m.id), '[]'::jsonb)
  FROM menu_merge m
 WHERE m.to_archive;

-- Блюда архивных меню удаляются каскадом: они уже в архиве
DELETE FROM canteen_menu c USING menu_merge m WHERE c.id = m.id AND m.to_archive;

DELETE FROM menu_items
 WHERE id IN (
   SELECT id
     FROM (SELECT i.id, m.keep_id,
                  row_number() OVER (
                    PARTITION BY COALESCE(m.keep_id, i.menu_id),
                                 to_jsonb(i) - ARRAY['id', 'menu_id', 'created_at', 'display_order']
                    ORDER BY m.keep_id IS NOT NULL, i.created_at, i.id) AS copy_no
             FROM menu_items i
             LEFT JOIN menu_merge m ON m.id = i.menu_id) ranked
    WHERE keep_id IS NOT NULL AND copy_no > 1);

-- Перенесённые блюда встают после блюд оставшегося меню
UPDATE menu_items i
   SET menu_id = moved.keep_id, display_order = moved.position
  FROM (SELECT i2.id, m.keep_id,
               COALESCE((SELECT max(k.display_order) FROM menu_items k WHERE k.menu_id = m.keep_id), 0)
                 + row_number() OVER (PARTITION BY m.keep_id ORDER BY m.id, i2.display_order, i2.id) AS position
          FROM menu_items i2
          JOIN menu_merge m ON m.id = i2.menu_id) moved
 WHERE i.id = moved.id;

DELETE FROM canteen_menu c USING menu_merge m WHERE c.id = m.id;

-- ---------------------------------------------------------------------------
-- 3. Уникальные индексы; прежние неуникальные покрыты ими и больше не нужны
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedules_group_date ON schedules(group_id, date);
DROP INDEX IF EXISTS idx_schedules_group_date;
CREATE UNIQUE INDEX IF NOT EXISTS uq_canteen_menu_date_meal ON canteen_menu(date, meal_type);
DROP INDEX IF EXISTS idx_canteen_menu_date;
