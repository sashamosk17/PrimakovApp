-- BE-304: отчество — необязательное: у иностранных учителей и в старых учётках его нет.
-- Повторный запуск безопасен.
ALTER TABLE users ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100);
