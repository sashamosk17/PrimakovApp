-- BE-300: на сервере canteen_menu создана старой схемой, где meal_type — ENUM. Новый код сравнивает
-- и вставляет текст: журнал действий и заполнение недели меню падали с ошибкой типов.
-- Приводит столбец к виду из 009. На чистой базе ничего не меняет, повторный запуск безопасен.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'canteen_menu' AND column_name = 'meal_type'
       AND data_type = 'USER-DEFINED'
  ) THEN
    ALTER TABLE canteen_menu ALTER COLUMN meal_type TYPE VARCHAR(20) USING meal_type::text;
    ALTER TABLE canteen_menu ADD CONSTRAINT canteen_menu_meal_type_check
      CHECK (meal_type IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'));
  END IF;
END $$;
