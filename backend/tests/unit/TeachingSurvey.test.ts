/** BE-295, BE-296, BE-305: правила СОП. Опрос идёт 20–27.12.2026. */
import { ManageSurveysUseCase, SURVEY_ENDS_IN_PAST, SURVEY_NOT_CLOSED, SURVEY_STARTED, SURVEY_TARGET_INVALID } from "../../src/application/survey/ManageSurveysUseCase";
import { ManageSurveyQuestionsUseCase, SURVEY_QUESTION_NOT_FOUND } from "../../src/application/survey/ManageSurveyQuestionsUseCase";
import { SurveyResultsUseCase } from "../../src/application/survey/SurveyResultsUseCase";
import { INVALID_ANSWERS, NOT_MY_TEACHER, SURVEY_NOT_OPEN, TakeSurveyUseCase } from "../../src/application/survey/TakeSurveyUseCase";
import { SURVEY_ALREADY_SUBMITTED } from "../../src/domain/repositories/ISurveyRepository";
import { SurveyInput } from "../../src/domain/validation/surveySchemas";
import { MockSurveyRepository } from "../../src/infrastructure/database/memory/MockSurveyRepository";

const BEFORE = new Date("2026-12-19T20:00:00Z");
const OPEN = new Date("2026-12-27T20:59:00Z");
const CLOSED = new Date("2026-12-27T21:01:00Z");
const INPUT: SurveyInput = {
  title: "Осень", titleEn: "Autumn", startsOn: "2026-12-20", endsOn: "2026-12-27", teacherId: null, subject: null, groups: [],
  questions: [
    { kind: "RATING", text: "Ясность требований", textEn: "Clear requirements" },
    { kind: "RATING", text: "Ясность объяснения", textEn: null },
    { kind: "TEXT", text: "Что было полезно?", textEn: null },
  ],
};
const MATH = { id: "math", name: "Соколова Анна", subjects: ["Алгебра"] };
const PHYS = { id: "phys", name: "Смирнов Олег", subjects: ["Физика"] };
const STUDENTS = ["s1", "s2", "s3", "s4", "s5", "s6"];

async function setup() {
  const repo = new MockSurveyRepository(Object.fromEntries(STUDENTS.map((id) => [id, [MATH, PHYS]])), {
    groups: { s1: "10-А", s2: "10-А", s3: "10-А", s4: "10-А", s5: "10-А", s6: "9-Б" },
    teaching: [
      { teacherId: "math", teacherName: MATH.name, subject: "Геометрия", groups: ["10-А"] },
      { teacherId: "math", teacherName: MATH.name, subject: "Алгебра", groups: ["9-Б", "10-А"] },
      { teacherId: "phys", teacherName: PHYS.name, subject: "Физика", groups: ["10-А"] },
    ],
  });
  const manage = new ManageSurveysUseCase(repo);
  const take = new TakeSurveyUseCase(repo);
  const results = new SurveyResultsUseCase(repo);
  const survey = (await manage.create(INPUT, BEFORE)).value;
  const [first, second, open] = survey.questions.map(({ id }) => id);
  const answers = (a: number | null, b: number | null, comment = "") => [
    { questionId: first, rating: a }, { questionId: second, rating: b }, { questionId: open, comment },
  ];
  const submit = (student: string, form = answers(5, 4), teacherId = "math", now = OPEN) =>
    take.submit(survey.id, student, { teacherId, answers: form }, now);
  return { repo, manage, take, results, survey, first, second, open, answers, submit };
}

describe("Прохождение анкет", () => {
  it("ученик видит по анкете на каждого учителя и отметку о прохождении", async () => {
    const { take, submit } = await setup();
    await submit("s1");
    const [open] = (await take.listOpen("s1", OPEN)).value;
    expect(open.teachers.map(({ id, isCompleted }) => [id, isCompleted])).toEqual([["math", true], ["phys", false]]);
    expect(open.questions).toHaveLength(3);
  });

  it("до начала и после конца последнего дня по Москве опроса у ученика нет", async () => {
    const { take, submit, answers } = await setup();
    expect((await take.listOpen("s1", BEFORE)).value).toEqual([]);
    expect((await take.listOpen("s1", CLOSED)).value).toEqual([]);
    expect((await submit("s1", answers(5, 5), "math", CLOSED)).error).toBe(SURVEY_NOT_OPEN);
  });

  it("вторая анкета на того же учителя не принимается, чужой учитель — отказ", async () => {
    const { submit, answers } = await setup();
    expect((await submit("s1")).isSuccess).toBe(true);
    expect((await submit("s1")).error).toBe(SURVEY_ALREADY_SUBMITTED);
    expect((await submit("s1", answers(5, 5), "other")).error).toBe(NOT_MY_TEACHER);
  });

  it("ответ нужен на каждый вопрос с оценкой, лишних и повторных быть не может", async () => {
    const { submit, first, second, open } = await setup();
    const bad = [
      [{ questionId: first, rating: 5 }],
      [{ questionId: first, rating: 5 }, { questionId: first, rating: 1 }, { questionId: second, rating: 5 }],
      [{ questionId: first, rating: 5 }, { questionId: second, rating: 5 }, { questionId: "unknown", rating: 5 }],
      [{ questionId: first, rating: 5 }, { questionId: second, comment: "текст" }],
      [{ questionId: first, rating: 5 }, { questionId: second, rating: 5 }, { questionId: open, rating: 5 }],
    ];
    for (const form of bad) expect((await submit("s1", form as never)).error).toBe(INVALID_ANSWERS);
    expect((await submit("s1", [{ questionId: first, rating: null }, { questionId: second, rating: 5 }] as never)).isSuccess).toBe(true);
  });
});

describe("Результаты", () => {
  it("до закрытия опроса результатов нет и у администрации", async () => {
    const { results, survey } = await setup();
    expect((await results.forAdmin(survey.id, OPEN)).error).toBe(SURVEY_NOT_CLOSED);
  });

  it("«затрудняюсь ответить» не входит в среднее; меньше пяти оценок — среднего нет", async () => {
    const { results, survey, submit, answers } = await setup();
    for (const [index, student] of STUDENTS.entries()) await submit(student, answers(index === 0 ? null : 4, index < 2 ? null : 5));
    const [teacher] = (await results.forAdmin(survey.id, CLOSED)).value.teachers;
    expect(teacher).toMatchObject({ teacherName: MATH.name, forms: 6, isWithheld: false });
    expect(teacher.questions.map(({ average, rated, unsure }) => [average, rated, unsure])).toEqual([[4, 5, 1], [null, 4, 2]]);
  });

  it("меньше пяти анкет — ни оценок, ни комментариев, только их число", async () => {
    const { results, survey, submit, answers } = await setup();
    for (const student of STUDENTS.slice(0, 4)) await submit(student, answers(1, 1, "Узнаваемый текст"));
    const result = (await results.forAdmin(survey.id, CLOSED)).value;
    expect(result.teachers).toEqual([{ teacherId: "math", teacherName: MATH.name, forms: 4, isWithheld: true, questions: [], comments: [] }]);
    expect(JSON.stringify((await results.exportSheets(survey.id, "ru", CLOSED)).value)).not.toContain("Узнаваемый");
  });

  it("учитель видит только себя, только после открытия и без скрытых комментариев", async () => {
    const { manage, results, survey, submit, answers } = await setup();
    for (const student of STUDENTS) {
      await submit(student, answers(5, 5, `Комментарий ${student}`));
      await submit(student, answers(1, 1, "О физике"), "phys");
    }
    expect((await results.forTeacher("math")).value).toEqual([]);
    expect((await manage.publish(survey.id, OPEN)).error).toBe(SURVEY_NOT_CLOSED);

    const admin = (await results.forAdmin(survey.id, CLOSED)).value;
    const hidden = admin.teachers.find(({ teacherId }) => teacherId === "math")!.comments[0];
    await results.setCommentHidden(survey.id, hidden.id, true);
    await manage.publish(survey.id, CLOSED);

    const [mine] = (await results.forTeacher("math")).value;
    expect(mine.teachers.map(({ teacherId }) => teacherId)).toEqual(["math"]);
    expect(mine.teachers[0].comments).toHaveLength(5);
    expect(mine.teachers[0].comments.map(({ text }) => text)).not.toContain(hidden.text);
    expect((await results.forTeacher("stranger")).value).toEqual([]);
  });
});

describe("Управление опросом", () => {
  it("начавшийся опрос изменить нельзя, до начала — можно", async () => {
    const { manage, survey } = await setup();
    expect((await manage.update(survey.id, { ...INPUT, title: "Зима" }, BEFORE)).value.title).toBe("Зима");
    expect((await manage.update(survey.id, INPUT, OPEN)).error).toBe(SURVEY_STARTED);
    expect((await manage.create(INPUT, CLOSED)).error).toBe(SURVEY_ENDS_IN_PAST);
  });
});

describe("Опрос об одном преподавателе (BE-305)", () => {
  const TARGETED: SurveyInput = { ...INPUT, teacherId: "math", subject: "Алгебра", groups: ["10-А"] };
  const RATED = (questions: { id: string; kind: string }[], rating = 5) =>
    questions.filter(({ kind }) => kind === "RATING").map(({ id }) => ({ questionId: id, rating }));

  it("для выбора — преподаватели с предметами и классами из расписания и число учеников в классах", async () => {
    const { manage } = await setup();
    expect((await manage.options(BEFORE)).value).toEqual({
      teachers: [
        { id: "math", name: MATH.name, subjects: [{ name: "Геометрия", groups: ["10-А"] }, { name: "Алгебра", groups: ["9-Б", "10-А"] }] },
        { id: "phys", name: PHYS.name, subjects: [{ name: "Физика", groups: ["10-А"] }] },
      ],
      groups: [{ name: "9-Б", students: 1 }, { name: "10-А", students: 5 }],
    });
  });

  it("анкету видит только выбранный класс: одна карточка с выбранным предметом", async () => {
    const { manage, take, survey } = await setup();
    await manage.remove(survey.id);
    const created = (await manage.create(TARGETED, BEFORE)).value;
    expect(created).toMatchObject({ teacherId: "math", teacherName: MATH.name, subject: "Алгебра", groups: ["10-А"] });
    const [open] = (await take.listOpen("s1", OPEN)).value;
    expect(open).toMatchObject({ subject: "Алгебра", teachers: [{ id: "math", name: MATH.name, subjects: ["Алгебра"], isCompleted: false }] });
    expect((await take.listOpen("s6", OPEN)).value).toEqual([]);
    expect((await take.listOpen("no-class", OPEN)).value).toEqual([]);
  });

  it("чужой класс и другой преподаватель — отказ сервера, вторая анкета — тоже", async () => {
    const { manage, take } = await setup();
    const { id, questions } = (await manage.create(TARGETED, BEFORE)).value;
    const send = (student: string, teacherId = "math") => take.submit(id, student, { teacherId, answers: RATED(questions) }, OPEN);
    expect((await send("s6")).error).toBe(NOT_MY_TEACHER);
    expect((await send("no-class")).error).toBe(NOT_MY_TEACHER);
    expect((await send("s1", "phys")).error).toBe(NOT_MY_TEACHER);
    expect((await send("s1")).isSuccess).toBe(true);
    expect((await send("s1")).error).toBe(SURVEY_ALREADY_SUBMITTED);
  });

  it("опрос обо всех преподавателях можно показать отдельным классам", async () => {
    const { manage, take, survey } = await setup();
    await manage.remove(survey.id);
    const { id, questions } = (await manage.create({ ...INPUT, groups: ["9-Б"] }, BEFORE)).value;
    expect((await take.listOpen("s1", OPEN)).value).toEqual([]);
    expect((await take.listOpen("s6", OPEN)).value[0].teachers).toHaveLength(2);
    expect((await take.submit(id, "s1", { teacherId: "math", answers: RATED(questions) }, OPEN)).error).toBe(NOT_MY_TEACHER);
  });

  it.each([
    { ...TARGETED, subject: "Физика" },
    { ...TARGETED, teacherId: "stranger" },
    { ...TARGETED, subject: "Геометрия", groups: ["9-Б", "10-А"] },
    { ...INPUT, groups: ["12-Я"] },
  ])("предмет и классы, которых у преподавателя нет, не принимаются (%#)", async (input) => {
    expect((await (await setup()).manage.create(input, BEFORE)).error).toBe(SURVEY_TARGET_INVALID);
  });

  it("узкий класс не раскрывает авторов: порог прежний, а учителю класс не называется", async () => {
    const { manage, take, results } = await setup();
    const { id, questions } = (await manage.create(TARGETED, BEFORE)).value;
    const send = (student: string) => take.submit(id, student, { teacherId: "math", answers: RATED(questions, 3) }, OPEN);
    for (const student of STUDENTS.slice(0, 4)) await send(student);
    expect((await results.forAdmin(id, CLOSED)).value.teachers).toMatchObject([{ forms: 4, isWithheld: true, questions: [], comments: [] }]);
    await send("s5");
    await manage.publish(id, CLOSED);
    const [mine] = (await results.forTeacher("math")).value;
    expect(mine).toMatchObject({ subject: "Алгебра", teachers: [{ forms: 5, isWithheld: false }] });
    expect(JSON.stringify(mine)).not.toContain("10-А");
  });

  it("в Excel указаны преподаватель, предмет, классы и сроки", async () => {
    const { manage, results } = await setup();
    const { id } = (await manage.create(TARGETED, BEFORE)).value;
    const sheets = (await results.exportSheets(id, "ru", CLOSED)).value;
    expect(sheets.map(({ name }) => name)).toEqual(["Оценки", "Комментарии", "Опрос"]);
    expect(sheets[2].rows).toEqual([
      ["Название", "Осень"], ["Преподаватель", MATH.name], ["Предмет", "Алгебра"], ["Кому виден", "10-А"], ["Сроки", "20.12.2026 – 27.12.2026"],
    ]);
  });
});

describe("Пул вопросов (BE-305)", () => {
  it("вопрос добавляется, правится и убирается, созданный опрос не меняется", async () => {
    const { repo, manage, survey } = await setup();
    const pool = new ManageSurveyQuestionsUseCase(repo);
    const input = { kind: "RATING" as const, text: "Темп урока", textEn: null, isDefault: true };
    const { id } = (await pool.create(input)).value;
    expect((await pool.update(id, { ...input, text: "Темп удобный", isDefault: false })).isSuccess).toBe(true);
    expect((await pool.list()).value).toEqual([{ id, ...input, text: "Темп удобный", isDefault: false }]);
    expect((await pool.remove(id)).isSuccess).toBe(true);
    expect((await pool.remove(id)).error).toBe(SURVEY_QUESTION_NOT_FOUND);
    expect((await pool.update(id, input)).error).toBe(SURVEY_QUESTION_NOT_FOUND);
    expect((await manage.list(OPEN)).value[0].questions).toEqual(survey.questions);
  });
});
