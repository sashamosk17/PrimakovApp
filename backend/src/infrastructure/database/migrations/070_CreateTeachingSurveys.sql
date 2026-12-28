-- BE-295: студенческая оценка преподавания (СОП).
-- Ответы анонимны: в survey_answers нет ни ученика, ни времени, ни номера анкеты,
-- а факт прохождения лежит отдельно, тоже без времени.
CREATE TABLE IF NOT EXISTS surveys (
  id UUID PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  title_en VARCHAR(200),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_on >= starts_on)
);
COMMENT ON COLUMN surveys.published_at IS 'Когда результаты открыты учителям; раньше их видит только администрация';

CREATE TABLE IF NOT EXISTS survey_questions (
  id UUID PRIMARY KEY,
  survey_id UUID NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('RATING', 'TEXT')),
  text VARCHAR(500) NOT NULL,
  text_en VARCHAR(500)
);
CREATE INDEX IF NOT EXISTS idx_survey_questions_survey ON survey_questions(survey_id);

CREATE TABLE IF NOT EXISTS survey_completions (
  survey_id UUID NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (survey_id, teacher_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_survey_completions_teacher ON survey_completions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_survey_completions_student ON survey_completions(student_id);

CREATE TABLE IF NOT EXISTS survey_answers (
  id UUID PRIMARY KEY,
  question_id UUID NOT NULL REFERENCES survey_questions(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
  comment VARCHAR(2000),
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  CHECK (rating IS NULL OR comment IS NULL)
);
COMMENT ON COLUMN survey_answers.rating IS 'Пусто у вопроса с оценкой — «затрудняюсь ответить»';
CREATE INDEX IF NOT EXISTS idx_survey_answers_question ON survey_answers(question_id, teacher_id);
CREATE INDEX IF NOT EXISTS idx_survey_answers_teacher ON survey_answers(teacher_id);
