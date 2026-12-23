-- BE-137: помета, сделана ли отметка в пансионе на территории кампуса.
-- Хранится только итог сравнения с зоной кампуса: координаты учеников в БД не попадают.
-- Прежние отметки сделаны без проверки — UNKNOWN. Повторный запуск безопасен.

ALTER TABLE boarding_checkins
  ADD COLUMN IF NOT EXISTS campus_presence VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN'
    CONSTRAINT boarding_checkins_campus_presence_check
    CHECK (campus_presence IN ('ON_CAMPUS', 'OFF_CAMPUS', 'UNKNOWN'));

COMMENT ON COLUMN boarding_checkins.campus_presence IS 'Отметка на кампусе или вне его; координаты не хранятся';
