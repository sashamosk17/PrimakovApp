-- BE-105: 028/029 перевели requests.type/status/priority из enum в VARCHAR без ограничений.
-- Приводим сохранённые значения к допустимым и запрещаем неизвестные через CHECK.
-- Значения совпадают с RequestType/RequestStatus/RequestPriority (IRequestRepository.ts)
-- и Zod-схемами (requestSchemas.ts). Повторный запуск безопасен.

-- 1. Регистр и пробелы: ' it ' -> 'IT'.
UPDATE requests SET type = UPPER(BTRIM(type))
 WHERE type <> UPPER(BTRIM(type)) AND UPPER(BTRIM(type)) IN ('IT', 'MAINTENANCE', 'CLEANING');
UPDATE requests SET status = UPPER(BTRIM(status))
 WHERE status <> UPPER(BTRIM(status)) AND UPPER(BTRIM(status)) IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
UPDATE requests SET priority = UPPER(BTRIM(priority))
 WHERE priority <> UPPER(BTRIM(priority)) AND UPPER(BTRIM(priority)) IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- 2. Неизвестное -> общее значение: тип MAINTENANCE; статус COMPLETED, если заявка закрыта (completed_at),
--    иначе PENDING (вернётся в очередь); приоритет MEDIUM (по умолчанию).
--    На томе из init.sql триггер update_requests_updated_at обновит updated_at исправленных строк.
UPDATE requests SET type = 'MAINTENANCE' WHERE type NOT IN ('IT', 'MAINTENANCE', 'CLEANING');
UPDATE requests SET status = CASE WHEN completed_at IS NOT NULL THEN 'COMPLETED' ELSE 'PENDING' END
 WHERE status NOT IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
UPDATE requests SET priority = 'MEDIUM' WHERE priority NOT IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- 3. Ограничения.
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_type_check;
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_status_check;
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_priority_check;
ALTER TABLE requests ADD CONSTRAINT requests_type_check CHECK (type IN ('IT', 'MAINTENANCE', 'CLEANING'));
ALTER TABLE requests ADD CONSTRAINT requests_status_check
  CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'));
ALTER TABLE requests ADD CONSTRAINT requests_priority_check CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT'));
