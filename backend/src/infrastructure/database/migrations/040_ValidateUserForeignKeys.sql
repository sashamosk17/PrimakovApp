-- BE-71: внешние ключи из 034 созданы NOT VALID — старые строки (сиды stories.author_id) могли ссылаться
-- на несуществующих пользователей: такие данные не проходят проверку ключей при восстановлении (data-only).
-- Строки остаются, «висячие» ссылки обнуляются (как при ON DELETE SET NULL), затем ключи проверяются.

UPDATE house_point_transactions t
   SET awarded_by = NULL
 WHERE t.awarded_by IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = t.awarded_by);

UPDATE house_point_transactions t
   SET student_id = NULL
 WHERE t.student_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = t.student_id);

UPDATE stories s
   SET author_id = NULL
 WHERE s.author_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.author_id);

ALTER TABLE house_point_transactions VALIDATE CONSTRAINT house_point_transactions_awarded_by_fkey;
ALTER TABLE house_point_transactions VALIDATE CONSTRAINT house_point_transactions_student_id_fkey;
ALTER TABLE stories VALIDATE CONSTRAINT stories_author_id_fkey;
