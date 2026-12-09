-- BE-23: роль STAFF (сотрудники, которые не преподают: воспитатели, хаус-мастеры, столовая).
-- На чистой БД users.role — VARCHAR с CHECK из 001 (имя ограничения сгенерировано Postgres),
-- на прод-томе из старого init.sql — enum user_role без CHECK. Обрабатываем оба варианта.
-- Новое значение enum в этой транзакции не используется, поэтому ADD VALUE допустим (Postgres 12+).

DO $$
DECLARE
  role_type TEXT;
  existing RECORD;
BEGIN
  SELECT a.atttypid::regtype::text INTO role_type
    FROM pg_attribute a
   WHERE a.attrelid = 'users'::regclass AND a.attname = 'role' AND NOT a.attisdropped;

  IF role_type = 'user_role' THEN
    EXECUTE 'ALTER TYPE user_role ADD VALUE IF NOT EXISTS ''STAFF'' AFTER ''TEACHER''';
    RETURN;
  END IF;

  FOR existing IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'c'
       AND c.conrelid = 'users'::regclass
       AND a.attname = 'role'
       AND c.conkey = ARRAY[a.attnum]  -- только CHECK по одному role, составные не трогаем
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', existing.conname);
  END LOOP;

  ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('STUDENT', 'TEACHER', 'STAFF', 'ADMIN', 'SUPERADMIN'));
END $$;
