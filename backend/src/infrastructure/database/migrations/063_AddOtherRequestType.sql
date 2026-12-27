-- BE-271: категория заявок «Другое». Значения совпадают с RequestType (IRequestRepository.ts)
-- и Zod-схемой (requestSchemas.ts). Повторный запуск безопасен.
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_type_check;
ALTER TABLE requests ADD CONSTRAINT requests_type_check CHECK (type IN ('IT', 'MAINTENANCE', 'CLEANING', 'OTHER'));
