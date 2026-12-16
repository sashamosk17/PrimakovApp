-- BE-70: индексы на столбцы внешних ключей, ссылающихся на users. Без них каждое DELETE FROM users
-- (окончательное удаление, BE-13) читает дочернюю таблицу целиком.
--
-- В старой схеме (init.sql) индексы idx_stories_author и idx_announcements_author частичные
-- (WHERE deleted_at IS NULL) и для ключа не годятся. Поэтому у новых имён суффикс _fk:
-- иначе IF NOT EXISTS молча пропустил бы их на прод-томе.
CREATE INDEX IF NOT EXISTS idx_announcements_author_fk ON announcements (author_id);
CREATE INDEX IF NOT EXISTS idx_stories_author_fk ON stories (author_id);
CREATE INDEX IF NOT EXISTS idx_house_transactions_awarded_by ON house_point_transactions (awarded_by);
CREATE INDEX IF NOT EXISTS idx_house_transactions_student ON house_point_transactions (student_id);
-- Имя совпадает с полным индексом init.sql, чтобы на прод-томе не появился дубликат.
CREATE INDEX IF NOT EXISTS idx_ratings_user ON ratings (user_id);
CREATE INDEX IF NOT EXISTS idx_system_settings_updated_by ON system_settings (updated_by);
