-- BE-233: нерешённые заявки на выезд читаются страницами от новых к старым (findPending),
-- а индекс был только по student_id — каждая страница просматривала всю таблицу.
-- Индекс частичный: решённые заявки, которых со временем большинство, в него не входят.
-- Повторный запуск безопасен, данные не меняются.

CREATE INDEX IF NOT EXISTS idx_weekend_leave_pending_created
  ON weekend_leave_requests (created_at DESC, id)
  WHERE status = 'PENDING';
