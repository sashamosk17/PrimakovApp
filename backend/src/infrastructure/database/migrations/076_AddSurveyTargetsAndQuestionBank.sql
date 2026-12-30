-- BE-305: опрос СОП об одном преподавателе и предмете, классы, которым он виден, и пул вопросов.
-- Прежние опросы остаются опросами обо всех преподавателях для всех классов.
ALTER TABLE surveys ADD COLUMN IF NOT EXISTS teacher_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE surveys ADD COLUMN IF NOT EXISTS subject VARCHAR(255);
ALTER TABLE surveys ADD COLUMN IF NOT EXISTS groups TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE surveys DROP CONSTRAINT IF EXISTS surveys_target_check;
ALTER TABLE surveys ADD CONSTRAINT surveys_target_check CHECK (
  (teacher_id IS NULL AND subject IS NULL) OR (teacher_id IS NOT NULL AND subject IS NOT NULL AND cardinality(groups) > 0)
);
CREATE INDEX IF NOT EXISTS idx_surveys_teacher ON surveys(teacher_id);
COMMENT ON COLUMN surveys.teacher_id IS 'Пусто — анкета на каждого преподавателя класса';
COMMENT ON COLUMN surveys.groups IS 'Классы, которым виден опрос; пустой список — всем';

CREATE TABLE IF NOT EXISTS survey_question_bank (
  id UUID PRIMARY KEY,
  position INTEGER GENERATED ALWAYS AS IDENTITY,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('RATING', 'TEXT')),
  text VARCHAR(500) NOT NULL,
  text_en VARCHAR(500),
  is_default BOOLEAN NOT NULL DEFAULT false
);
COMMENT ON TABLE survey_question_bank IS 'Пул вопросов: в опрос они копируются, поэтому правка пула созданные опросы не меняет';
COMMENT ON COLUMN survey_question_bank.is_default IS 'Входит в заготовку нового опроса';

INSERT INTO survey_question_bank (id, kind, text, text_en, is_default)
SELECT gen_random_uuid(), q.kind, q.text, q.text_en, true
  FROM (VALUES
    (1, 'RATING', 'Учитель понятно объясняет, чего ждёт от учеников и как ставит оценки', 'The teacher makes the requirements and grading clear'),
    (2, 'RATING', 'Учитель ясно и последовательно объясняет материал', 'The teacher explains the material clearly and in order'),
    (3, 'RATING', 'Учитель поддерживает контакт с классом', 'The teacher keeps in touch with the class'),
    (4, 'RATING', 'Учителю можно задать вопрос вне урока', 'I can ask the teacher a question outside the lesson'),
    (5, 'TEXT', 'Что было полезно?', 'What was useful?'),
    (6, 'TEXT', 'Что стоит изменить?', 'What should change?')
  ) AS q(ord, kind, text, text_en)
 WHERE NOT EXISTS (SELECT 1 FROM survey_question_bank)
 ORDER BY q.ord;
