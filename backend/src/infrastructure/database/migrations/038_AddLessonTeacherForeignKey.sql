-- BE-69: у lessons.teacher_id не было внешнего ключа — после окончательного удаления учётки
-- учителя в расписании оставался «сиротский» UUID. Урок остаётся, ссылка обнуляется.
-- На томе, поднятом из старого init.sql, ключ уже есть: пересоздаём под единым именем.

ALTER TABLE lessons ALTER COLUMN teacher_id DROP NOT NULL;

DO $$
DECLARE
  existing RECORD;
BEGIN
  FOR existing IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f'
       AND c.conrelid = 'lessons'::regclass
       AND c.confrelid = 'users'::regclass
       AND a.attname = 'teacher_id'
  LOOP
    EXECUTE format('ALTER TABLE lessons DROP CONSTRAINT %I', existing.conname);
  END LOOP;
END $$;

UPDATE lessons l
   SET teacher_id = NULL
 WHERE l.teacher_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = l.teacher_id);

ALTER TABLE lessons
  ADD CONSTRAINT lessons_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE SET NULL;

-- Имя как в старом init.sql, чтобы не получить два одинаковых индекса.
CREATE INDEX IF NOT EXISTS idx_lessons_teacher ON lessons(teacher_id);
