-- BE-106: удаляем неиспользуемые представления заявок из 028/029 (и init.sql).
-- active_requests сортировал priority (VARCHAR) по алфавиту: URGENT, MEDIUM, LOW, HIGH.
-- service_requests (SELECT * FROM requests) — алиас без читателей; оба view мешают менять типы колонок requests.
-- Backend читает только таблицу requests (PostgresRequestRepository). Данные не затрагиваются.
-- Повторный запуск безопасен.

DROP VIEW IF EXISTS active_requests;
DROP VIEW IF EXISTS service_requests;
