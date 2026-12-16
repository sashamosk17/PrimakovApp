-- BE-55: статус модерации отзыва. Уже существующие отзывы считаются опубликованными.
ALTER TABLE ratings ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'APPROVED'
  CONSTRAINT ratings_status_check CHECK (status IN ('APPROVED', 'HIDDEN', 'PENDING'));
