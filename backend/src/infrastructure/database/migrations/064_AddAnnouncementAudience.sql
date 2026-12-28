-- Аудитория и срок объявлений (BE-275). Пустые массивы — видят все; expires_on — последний день показа по Москве.
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience_roles TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience_classes TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS expires_on DATE;
