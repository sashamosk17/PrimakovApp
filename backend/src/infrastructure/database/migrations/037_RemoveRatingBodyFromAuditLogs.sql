-- BE-64: тело запроса (текст и оценка отзыва) не должно храниться в журнале аудита.
UPDATE audit_logs SET details = details - 'body' WHERE entity = 'RATING' AND details ? 'body';
