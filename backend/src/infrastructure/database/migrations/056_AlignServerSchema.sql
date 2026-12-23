-- BE-260: на сервере часть таблиц создана старой схемой, и CREATE TABLE IF NOT EXISTS их не изменил.
-- Сверено по списку колонок сервера 2026-12-23. На чистой базе миграция ничего не меняет.
-- Повторный запуск безопасен.

-- Сторис без картинки; обнуление автора при стирании учётки (ON DELETE SET NULL)
ALTER TABLE stories ALTER COLUMN image_url DROP NOT NULL;
ALTER TABLE stories ALTER COLUMN author_id DROP NOT NULL;

-- Объявление без полного текста
ALTER TABLE announcements ALTER COLUMN content DROP NOT NULL;

-- Просмотр сторис: сервер приложения не передаёт id, а повтор отсекает по паре (сторис, пользователь)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'story_views' AND column_name = 'id'
  ) THEN
    ALTER TABLE story_views ALTER COLUMN id SET DEFAULT gen_random_uuid();

    -- Из повторов остаётся самый ранний просмотр
    DELETE FROM story_views v
     USING (SELECT ctid, row_number() OVER (PARTITION BY story_id, user_id ORDER BY viewed_at, id) AS n
              FROM story_views) d
     WHERE v.ctid = d.ctid AND d.n > 1;

    CREATE UNIQUE INDEX IF NOT EXISTS uq_story_views_story_user ON story_views (story_id, user_id);
  END IF;
END $$;

-- Название блюда: API принимает до 255 знаков. todays_menu из старого init.sql не используется
-- приложением и не даёт менять тип колонки.
DROP VIEW IF EXISTS todays_menu;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'menu_items' AND column_name = 'name'
       AND character_maximum_length < 255
  ) THEN
    ALTER TABLE menu_items ALTER COLUMN name TYPE VARCHAR(255);
  END IF;
END $$;
