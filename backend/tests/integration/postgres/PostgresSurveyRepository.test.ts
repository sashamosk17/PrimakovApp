/** BE-295, BE-296: SQL СОП и анонимность на настоящем Postgres. */
import { randomUUID } from "crypto";
import { Survey } from "../../../src/domain/entities/Survey";
import { SURVEY_ALREADY_SUBMITTED } from "../../../src/domain/repositories/ISurveyRepository";
import { PostgresSurveyRepository } from "../../../src/infrastructure/database/postgres/PostgresSurveyRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

describeWithDb("PostgresSurveyRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresSurveyRepository;
  let teacher: string;
  let survey: Survey;

  beforeAll(async () => {
    db = await createTestDatabase("survey_repo");
    repo = new PostgresSurveyRepository(db.pool);
  }, 180_000);
  beforeEach(async () => {
    await db.truncateAll();
    teacher = await addUser("TEACHER", null, "Соколова");
    survey = {
      id: randomUUID(), title: "Осень", titleEn: null, startsOn: "2026-12-20", endsOn: "2026-12-27", publishedAt: null,
      questions: [
        { id: randomUUID(), kind: "RATING", text: "Ясность", textEn: "Clarity" },
        { id: randomUUID(), kind: "TEXT", text: "Что изменить?", textEn: null },
      ],
    };
    await repo.save(survey);
  });
  afterAll(() => db?.drop(), 180_000);

  async function addUser(role: string, group: string | null, lastName = "Ученик"): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, created_at, updated_at)
       VALUES ($1, $2, 'x', 'Анна', $3, $4, $5, true, now(), now())`,
      [id, `${id}@example.org`, lastName, role, group]
    );
    return id;
  }
  async function addLesson(group: string, date: string, teacherId: string, subject: string, substitution: string | null = null) {
    const { rows: [{ id }] } = await db.pool.query(
      `INSERT INTO schedules (id, group_id, date) VALUES (gen_random_uuid(), $1, $2)
       ON CONFLICT (group_id, date) DO UPDATE SET group_id = EXCLUDED.group_id RETURNING id`,
      [group, date]
    );
    await db.pool.query(
      `INSERT INTO lessons (id, schedule_id, subject, teacher_id, start_time, end_time, room_number, room_building, substitution_comment)
       VALUES (gen_random_uuid(), $1, $2, $3, '09:00', '09:45', '1', 'A', $4)`,
      [id, subject, teacherId, substitution]
    );
  }
  const submit = (studentId: string, rating: number | null, comment?: string) =>
    repo.submit({
      surveyId: survey.id, teacherId: teacher, studentId,
      answers: [{ questionId: survey.questions[0].id, rating }, ...(comment ? [{ questionId: survey.questions[1].id, comment }] : [])],
    });

  it("опрос читается с вопросами по порядку, заменяется, открывается и удаляется", async () => {
    expect((await repo.findById(survey.id)).value).toEqual(survey);
    const changed = { ...survey, title: "Зима", questions: [...survey.questions].reverse() };
    await repo.save(changed);
    expect((await repo.getAll()).value).toEqual([{ ...changed, forms: 0 }]);
    const at = new Date("2026-12-28T09:00:00Z");
    await repo.publish(survey.id, at);
    expect((await repo.findById(survey.id)).value?.publishedAt).toEqual(at);
    expect((await repo.delete(survey.id)).value).toBe(true);
    expect((await repo.delete(survey.id)).value).toBe(false);
    expect((await repo.findById(survey.id)).value).toBeNull();
  });

  it("учителя — по расписанию класса за период, без замен, чужих классов и заблокированных", async () => {
    const student = await addUser("STUDENT", "10-А");
    const other = await addUser("TEACHER", null, "Смирнов");
    const blocked = await addUser("TEACHER", null, "Блок");
    await db.pool.query("UPDATE users SET is_active = false WHERE id = $1", [blocked]);
    await addLesson("10-А", "2026-12-01", teacher, "Геометрия");
    await addLesson("10-А", "2026-12-02", teacher, "Алгебра");
    await addLesson("10-А", "2026-12-03", other, "Физика", "Замена");
    await addLesson("10-А", "2026-06-01", other, "Физика");
    await addLesson("11-А", "2026-12-02", other, "Физика");
    await addLesson("10-А", "2026-12-04", blocked, "Химия");

    const teachers = (await repo.getTeachersOf(student, "2026-11-01", "2026-12-27")).value;
    expect(teachers).toEqual([{ id: teacher, name: "Соколова Анна", subjects: ["Алгебра", "Геометрия"] }]);
    expect((await repo.getTeachersOf(await addUser("STUDENT", null), "2026-11-01", "2026-12-27")).value).toEqual([]);
  });

  it("средняя считается без «затрудняюсь», повторная анкета отклоняется целиком", async () => {
    const [a, b, c] = [await addUser("STUDENT", "10-А"), await addUser("STUDENT", "10-А"), await addUser("STUDENT", "10-А")];
    await submit(a, 5, "Полезно");
    await submit(b, 2);
    await submit(c, null);
    expect((await submit(a, 1, "Ещё раз")).error).toBe(SURVEY_ALREADY_SUBMITTED);

    expect((await repo.getScores(survey.id)).value).toEqual([
      { teacherId: teacher, teacherName: "Соколова Анна", questionId: survey.questions[0].id, answers: 3, rated: 2, average: 3.5 },
    ]);
    expect((await repo.getScores(survey.id, a)).value).toEqual([]);
    const [comment] = (await repo.getComments(survey.id, teacher)).value;
    expect(comment).toMatchObject({ text: "Полезно", isHidden: false });
    expect((await repo.setCommentHidden(survey.id, comment.id, true)).value).toBe(true);
    expect((await repo.setCommentHidden(randomUUID(), comment.id, false)).value).toBe(false);
    expect((await repo.getComments(survey.id)).value[0].isHidden).toBe(true);
    expect((await repo.getAll()).value[0].forms).toBe(3);
    expect((await repo.getCompletedTeacherIds(survey.id, a)).value).toEqual([teacher]);
  });

  it("по таблицам нельзя сопоставить ученика и ответ: ни столбцами, ни номером транзакции, ни порядком строк", async () => {
    const students = await Promise.all(Array.from({ length: 12 }, () => addUser("STUDENT", "10-А")));
    for (const student of students) await submit(student, 3);

    const { rows: columns } = await db.pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'survey_answers' ORDER BY 1"
    );
    expect(columns.map(({ column_name }) => column_name)).toEqual(["comment", "id", "is_hidden", "question_id", "rating", "teacher_id"]);
    const marks = await db.pool.query("SELECT student_id, xmin::text AS tx FROM survey_completions ORDER BY ctid");
    expect(new Set(marks.rows.map(({ tx }) => tx)).size).toBe(1);
    expect(marks.rows.map(({ student_id }) => student_id)).not.toEqual(students);
    expect(marks.rows.map(({ student_id }) => student_id).sort()).toEqual([...students].sort());
  });

  it("одновременные анкеты одного класса не теряются и не блокируют друг друга", async () => {
    const students = await Promise.all(Array.from({ length: 8 }, () => addUser("STUDENT", "10-А")));
    const results = await Promise.all([...students, students[0]].map((student) => submit(student, 4)));
    expect(results.filter(({ isSuccess }) => isSuccess)).toHaveLength(8);
    expect((await repo.getScores(survey.id)).value[0].answers).toBe(8);
    expect((await repo.getAll()).value[0].forms).toBe(8);
  });

  it("стирание учётки ученика не меняет результаты", async () => {
    const student = await addUser("STUDENT", "10-А");
    await submit(student, 5);
    await db.pool.query("DELETE FROM users WHERE id = $1", [student]);
    expect((await repo.getScores(survey.id)).value[0].answers).toBe(1);
  });
});
