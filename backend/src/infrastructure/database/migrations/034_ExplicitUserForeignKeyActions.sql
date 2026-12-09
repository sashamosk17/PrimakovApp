-- BE-13: окончательное удаление учёток (DELETE FROM users) не должно падать на внешних ключах.
-- У house_point_transactions.awarded_by/student_id не было ON DELETE (NO ACTION), у stories.author_id
-- на чистой БД нет внешнего ключа вовсе (010a добавил столбец без него, 029 его уже не добавляет).
-- Баллы Домов, сторис остаются; связь с удалённым пользователем обнуляется (ON DELETE SET NULL).
-- Остальные ключи на users уже заданы явно: CASCADE (оценки, дедлайны, чекины, выезды, отзывы,
-- просмотры сторис, объявления, заявки автора) или SET NULL (аудит, исполнитель заявки, настройки).
-- Имена старых ограничений на сервере могли отличаться (init.sql), поэтому ищем их по столбцу.

ALTER TABLE house_point_transactions ALTER COLUMN awarded_by DROP NOT NULL;

DO $$
DECLARE
  target RECORD;
  existing RECORD;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('house_point_transactions', 'awarded_by', 'house_point_transactions_awarded_by_fkey'),
      ('house_point_transactions', 'student_id', 'house_point_transactions_student_id_fkey'),
      ('stories', 'author_id', 'stories_author_id_fkey')
    ) AS t(table_name, column_name, constraint_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = target.table_name
         AND column_name = target.column_name
    ) THEN
      CONTINUE;
    END IF;

    FOR existing IN
      SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f'
         AND c.conrelid = to_regclass(target.table_name)
         AND c.confrelid = 'users'::regclass
         AND a.attname = target.column_name
    LOOP
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', target.table_name, existing.conname);
    END LOOP;

    -- NOT VALID: старые строки могут ссылаться на несуществующих авторов (сиды);
    -- для новых строк и для ON DELETE ограничение работает сразу.
    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES users(id) ON DELETE SET NULL NOT VALID',
      target.table_name, target.constraint_name, target.column_name
    );
  END LOOP;
END $$;
