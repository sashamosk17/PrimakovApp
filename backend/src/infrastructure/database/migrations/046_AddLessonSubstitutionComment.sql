-- BE-213: комментарий администратора к замене учителя («болеет») дописывался в описание ДЗ
-- (`§5 | [Замена: болеет]`), и его видели ученики. Теперь он хранится отдельно.
-- Длина — как в substituteTeacherSchema (comment).
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS substitution_comment VARCHAR(1000);

COMMENT ON COLUMN lessons.substitution_comment IS 'Комментарий к замене учителя; виден только учителям и администрации';

-- Пометки стояли в конце описания: `[ДЗ | ][Замена: ...][ | [Замена: ...]]...`. Текст до первой — само ДЗ.
-- Из нескольких замен остаётся последняя: прежние относились к другому учителю.
-- Обрезка до 1000 — на случай комментариев, записанных до появления ограничения.
UPDATE lessons
   SET substitution_comment = NULLIF(left(btrim(
         substring(homework_description from '^(?:.* \| )?\[Замена: (.*)\]$')), 1000), ''),
       homework_description = CASE
         WHEN homework_description LIKE '[Замена: %' THEN NULL
         ELSE NULLIF(regexp_replace(
           left(homework_description, strpos(homework_description, ' | [Замена: ') - 1), '^\s+$', ''), '')
       END
 WHERE homework_description LIKE '[Замена: %]'
    OR homework_description LIKE '% | [Замена: %]';
