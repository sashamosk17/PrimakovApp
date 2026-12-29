-- BE-301: в lessons из старого init.sql предмет — VARCHAR(100), кабинет и корпус — VARCHAR(20), а API
-- принимает 255, 50 и 100 знаков. CREATE TABLE IF NOT EXISTS из 002a колонки не расширил, и урок с длинным
-- названием не сохранялся («value too long»). Приводит длины к виду из 002a.
-- На чистой базе ничего не меняет, повторный запуск безопасен.
DO $$
DECLARE
  target RECORD;
BEGIN
  FOR target IN
    SELECT wanted.name, wanted.length
      FROM (VALUES ('subject', 255), ('room_number', 50), ('room_building', 100)) AS wanted(name, length)
      JOIN information_schema.columns c
        ON c.table_schema = current_schema() AND c.table_name = 'lessons' AND c.column_name = wanted.name
     WHERE c.character_maximum_length < wanted.length
  LOOP
    EXECUTE format('ALTER TABLE lessons ALTER COLUMN %I TYPE VARCHAR(%s)', target.name, target.length);
  END LOOP;
END $$;
