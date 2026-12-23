-- BE-153: ДЗ урока создаёт дедлайны ученикам класса. source_lesson_id отличает их от созданных вручную (NULL).
-- Урок удалён — выполненный дедлайн остаётся без ссылки, незавершённые удаляет приложение (deleteLesson).
-- Старые дедлайны и уже заданные ДЗ не меняются.
ALTER TABLE deadlines
  ADD COLUMN IF NOT EXISTS source_lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL;

COMMENT ON COLUMN deadlines.source_lesson_id IS 'Урок, из ДЗ которого создан дедлайн; NULL — создан вручную или урок удалён';

-- Один дедлайн на ученика и урок. Урок — первым: по индексу идут и выборка по уроку, и внешний ключ.
CREATE UNIQUE INDEX IF NOT EXISTS uq_deadlines_source_lesson_user
  ON deadlines (source_lesson_id, user_id)
  WHERE source_lesson_id IS NOT NULL;
