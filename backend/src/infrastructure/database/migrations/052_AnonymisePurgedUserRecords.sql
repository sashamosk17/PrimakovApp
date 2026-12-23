-- BE-68: окончательное стирание учётки обезличивает записи, а не удаляет их.
-- announcements.author_id и requests.creator_id были ON DELETE CASCADE: вместе с автором исчезали
-- объявления и заявки с историей. Теперь ссылка обнуляется (ON DELETE SET NULL). Тексты и аудит
-- стирает само приложение в той же транзакции (anonymiseUserRecords.ts).
-- Имена старых ограничений на сервере могли отличаться (init.sql), поэтому ищем их по столбцу.

ALTER TABLE announcements ALTER COLUMN author_id DROP NOT NULL;
ALTER TABLE requests ALTER COLUMN creator_id DROP NOT NULL;

DO $$
DECLARE
  target RECORD;
  existing RECORD;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('announcements', 'author_id', 'announcements_author_id_fkey'),
      ('requests', 'creator_id', 'requests_creator_id_fkey')
    ) AS t(table_name, column_name, constraint_name)
  LOOP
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

    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES users(id) ON DELETE SET NULL',
      target.table_name, target.constraint_name, target.column_name
    );
  END LOOP;
END $$;

-- Фоновые проверки раньше копировали в журнал имя, класс и комнату ученика (до BE-11) и заголовок
-- заявки (до BE-121). Удаляется необратимо, остальные поля записи сохраняются.
UPDATE audit_logs
SET details = details - ARRAY['studentName', 'groupName', 'roomNumber', 'title']
WHERE action IN ('BOARDING_CURFEW_VIOLATION', 'SLA_BREACH_DETECTED')
  AND jsonb_typeof(details) = 'object'
  AND details ?| ARRAY['studentName', 'groupName', 'roomNumber', 'title'];
