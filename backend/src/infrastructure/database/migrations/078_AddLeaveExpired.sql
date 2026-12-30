-- BE-306: ученик видит, что заявку никто не успел рассмотреть, а не «отклонено».
-- pending_notice стирается после уведомления, поэтому признак хранится отдельно.
ALTER TABLE weekend_leave_requests
  ADD COLUMN IF NOT EXISTS expired BOOLEAN NOT NULL DEFAULT false;

-- Уже закрытые системой: ещё не уведомлённые и найденные по записи воркера в журнале (BE-219)
UPDATE weekend_leave_requests l
SET expired = true
WHERE l.status = 'REJECTED'
  AND NOT l.expired
  AND (
    l.pending_notice = 'EXPIRED'
    OR EXISTS (
      SELECT 1 FROM audit_logs a
      WHERE a.action = 'LEAVE_REQUEST_STATUS_CHANGED'
        AND a.entity_id::text = l.id::text
        AND a.details->>'reason' = 'EXPIRED'
    )
  );
