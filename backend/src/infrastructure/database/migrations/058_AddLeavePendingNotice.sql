-- BE-257: решения по выезду, о которых ученик ещё не уведомлён. Прежние решения (NULL) не досылаются.
ALTER TABLE weekend_leave_requests
  ADD COLUMN IF NOT EXISTS pending_notice VARCHAR(10)
  CONSTRAINT chk_weekend_leave_pending_notice CHECK (pending_notice IN ('DECIDED', 'EXPIRED'));

CREATE INDEX IF NOT EXISTS idx_weekend_leave_pending_notice
  ON weekend_leave_requests (id)
  WHERE pending_notice IS NOT NULL;
