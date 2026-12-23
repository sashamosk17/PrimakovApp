-- BE-253: выборки пансиона не должны расти вместе с историей. Данные не меняются, повторный запуск безопасен.

-- Последняя отметка ученика. Индекс только по student_id становится лишним: этот начинается с того же столбца.
CREATE INDEX IF NOT EXISTS idx_boarding_checkins_student_date
  ON boarding_checkins (student_id, check_in_time DESC);
DROP INDEX IF EXISTS idx_boarding_checkins_student;

-- Одобренные выезды, которые ещё могут действовать. Дата возвращения — строка в формате клиента: берём её день,
-- нестандартную считаем самой поздней — её разбирает приложение. Выражение — как LEAVE_RETURN_DAY
-- в PostgresBoardingRepository.ts, иначе запрос не попадёт в индекс.
CREATE INDEX IF NOT EXISTS idx_weekend_leave_approved_return
  ON weekend_leave_requests ((
    (CASE WHEN return_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN left(return_date, 10) ELSE '9999-12-31' END) COLLATE "C"
  ))
  WHERE status = 'APPROVED';
