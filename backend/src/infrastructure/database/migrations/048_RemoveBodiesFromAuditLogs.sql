-- BE-122: тела запросов (ФИО, контакты, оценки) удаляются из старых записей аудита необратимо.
-- Остаются тела меню столовой: путь пишется относительно /api/admin, поэтому начинается с /canteen/.
UPDATE audit_logs
SET details = details - 'body'
WHERE jsonb_typeof(details) = 'object'
  AND details ? 'body'
  AND COALESCE(details->>'path', '') NOT LIKE '/canteen/%';
