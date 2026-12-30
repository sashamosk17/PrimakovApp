/** BE-295, BE-296, BE-305: роли, проверка ввода, коды ошибок и анонимность ответов СОП. */
import express from "express";
import request from "supertest";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockSurveyRepository } from "../../src/infrastructure/database/memory/MockSurveyRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { surveyRoutes } from "../../src/presentation/routes/surveyRoutes";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const as = (role: Role, userId = `${role}-1`) => ({
  Authorization: `Bearer ${signToken({ userId, email: "a@primakov.school", role, permissions: [] })}`,
});
const survey = {
  title: "Осень", titleEn: "", startsOn: "2026-12-20", endsOn: "2026-12-27",
  questions: [{ kind: "RATING", text: "Ясность" }, { kind: "TEXT", text: "Что изменить?" }],
};

function setup() {
  const students = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`s${i}`, [{ id: TEACHER, name: "Соколова Анна", subjects: ["Алгебра"] }]]));
  const surveys = new MockSurveyRepository(students, {
    groups: { s0: "10-А", s1: "9-Б" },
    teaching: [{ teacherId: TEACHER, teacherName: "Соколова Анна", subject: "Алгебра", groups: ["10-А"] }],
  });
  const auditRepository = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/surveys", surveyRoutes(surveys));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(), requestRepository: new MockRequestRepository(), ratingRepository: new MockRatingRepository(),
    auditRepository, surveyRepository: surveys, spreadsheet: new XlsxSpreadsheet(),
  }));
  app.use(errorHandlerMiddleware);
  const admin = (method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: object) =>
    request(app)[method](`/api/admin/surveys${path}`).set(as("ADMIN")).send(body);
  const submit = (student: string, id: string, body: object) =>
    request(app).post(`/api/surveys/${id}/forms`).set(as("STUDENT", student)).send(body);
  return { app, admin, submit };
}
const at = (time: string) => jest.setSystemTime(new Date(time));

describe("СОП", () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-19T09:00:00Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout"] }));
  afterEach(() => jest.useRealTimers());

  it("весь путь: опрос → анкеты → скрытие комментария → открытие учителю → Excel", async () => {
    const { app, admin, submit } = setup();
    const created = await admin("post", "", survey);
    expect(created.status).toBe(201);
    const { id, questions: [rating, text] } = created.body.data;
    expect(created.body.data).toMatchObject({ status: "SCHEDULED", titleEn: null });

    at("2026-12-21T09:00:00Z");
    for (let i = 0; i < 6; i++) {
      const body = { teacherId: TEACHER, answers: [{ questionId: rating.id, rating: 4 }, { questionId: text.id, comment: `Мнение ${i}` }] };
      expect((await submit(`s${i}`, id, body)).status).toBe(201);
      if (i === 0) {
        const again = await submit("s0", id, body);
        expect([again.status, again.body.error.code]).toEqual([409, "SURVEY_ALREADY_SUBMITTED"]);
      }
    }
    expect((await admin("get", `/${id}/results`)).status).toBe(409);

    at("2026-12-28T09:00:00Z");
    const results = await admin("get", `/${id}/results`);
    expect(results.body.data.teachers[0]).toMatchObject({ forms: 6, questions: [{ average: 4, rated: 6, unsure: 0 }] });
    // Ни ученика, ни номера анкеты в ответе нет
    expect(JSON.stringify(results.body)).not.toMatch(/student|"s\d"/i);
    const [comment] = results.body.data.teachers[0].comments;
    expect((await admin("patch", `/${id}/comments/${comment.id}`, { isHidden: true })).status).toBe(200);
    expect((await admin("post", `/${id}/publish`)).status).toBe(200);

    const mine = await request(app).get("/api/surveys/my-results").set(as("TEACHER", TEACHER));
    expect(mine.body.data[0].teachers[0].comments).toHaveLength(5);
    expect((await request(app).get("/api/surveys/my-results").set(as("TEACHER", OTHER))).body.data).toEqual([]);
    const file = await admin("get", `/${id}/results/export?lang=en`);
    expect([file.status, file.headers["content-disposition"]]).toEqual([200, 'attachment; filename="teaching-survey.xlsx"']);
  });

  it("чужой учитель — 403, закрытый опрос — 409, неизвестный — 404", async () => {
    const { admin, submit } = setup();
    const { id, questions: [rating] } = (await admin("post", "", survey)).body.data;
    const answers = [{ questionId: rating.id, rating: 4 }];
    expect((await submit("s0", id, { teacherId: TEACHER, answers })).body.error.code).toBe("SURVEY_NOT_OPEN");
    at("2026-12-21T09:00:00Z");
    expect((await submit("s0", id, { teacherId: OTHER, answers })).status).toBe(403);
    expect((await submit("s0", OTHER, { teacherId: TEACHER, answers })).status).toBe(404);
    expect((await submit("s0", id, { teacherId: TEACHER, answers: [] })).body.error.code).toBe("INVALID_ANSWERS");
    expect((await admin("put", `/${id}`, survey)).body.error.code).toBe("SURVEY_STARTED");
    expect((await admin("delete", `/${id}`)).status).toBe(200);
    expect((await admin("delete", `/${id}`)).status).toBe(404);
  });

  it.each([
    { ...survey, title: " " },
    { ...survey, startsOn: "2026-12-28" },
    { ...survey, startsOn: "2026-02-30" },
    { ...survey, questions: [] },
    { ...survey, questions: [{ kind: "TEXT", text: "Только текст" }] },
    { ...survey, publishedAt: "2026-01-01" },
    { ...survey, teacherId: TEACHER },
    { ...survey, subject: "Алгебра", groups: ["10-А"] },
    { ...survey, teacherId: TEACHER, subject: "Алгебра", groups: [] },
    { ...survey, teacherId: "не id", subject: "Алгебра", groups: ["10-А"] },
    { ...survey, teacherId: OTHER, subject: "Алгебра", groups: ["10-А"] },
    { ...survey, teacherName: "Другое имя" },
  ])("неверный опрос — 400 (%#)", async (body) => {
    expect((await setup().admin("post", "", body)).status).toBe(400);
  });

  it.each([
    { answers: [{ questionId: OTHER, rating: 6 }] },
    { answers: [{ questionId: OTHER, rating: 0 }] },
    { answers: [{ questionId: OTHER, rating: 4, comment: "и текст" }] },
    { answers: [], studentId: "s1" },
  ])("неверная анкета — 400 (%#)", async (body) => {
    expect((await setup().submit("s0", OTHER, { teacherId: TEACHER, ...body })).status).toBe(400);
  });

  it("роли: анкеты — ученику, свои результаты — учителю, управление — администрации", async () => {
    const { app } = setup();
    const status = async (method: "get" | "post", path: string, role?: Role) =>
      (await (role ? request(app)[method](path).set(as(role)) : request(app)[method](path))).status;
    for (const role of ["TEACHER", "ADMIN", "STAFF"] as Role[]) {
      expect(await status("get", "/api/surveys/open", role)).toBe(403);
      expect(await status("post", `/api/surveys/${OTHER}/forms`, role)).toBe(403);
    }
    for (const role of ["STUDENT", "ADMIN", "STAFF"] as Role[]) expect(await status("get", "/api/surveys/my-results", role)).toBe(403);
    for (const role of ["STUDENT", "TEACHER", "STAFF"] as Role[]) {
      expect(await status("get", "/api/admin/surveys", role)).toBe(403);
      expect(await status("get", `/api/admin/surveys/${OTHER}/results`, role)).toBe(403);
      expect(await status("get", `/api/admin/surveys/${OTHER}/results/export`, role)).toBe(403);
    }
    expect(await status("get", "/api/surveys/open")).toBe(401);
    for (const path of ["/api/admin/surveys/options", "/api/admin/surveys/questions"]) {
      for (const role of ["STUDENT", "TEACHER", "STAFF"] as Role[]) expect(await status("get", path, role)).toBe(403);
      expect(await status("get", path)).toBe(401);
    }
    expect(await status("post", "/api/admin/surveys/questions", "TEACHER")).toBe(403);
  });

  it("опрос об одном преподавателе: видит и заполняет только выбранный класс", async () => {
    const { app, admin, submit } = setup();
    expect((await admin("get", "/options")).body.data.teachers).toEqual([
      { id: TEACHER, name: "Соколова Анна", subjects: [{ name: "Алгебра", groups: ["10-А"] }] },
    ]);
    const target = { teacherId: TEACHER, subject: "Алгебра", groups: ["10-А"] };
    const created = await admin("post", "", { ...survey, ...target, groups: ["10-А", "10-А"] });
    expect(created.body.data).toMatchObject({ ...target, teacherName: "Соколова Анна" });
    at("2026-12-21T09:00:00Z");
    const { id, questions: [rating] } = created.body.data;
    const open = async (student: string) => (await request(app).get("/api/surveys/open").set(as("STUDENT", student))).body.data;
    expect(await open("s0")).toMatchObject([{ id, subject: "Алгебра", teachers: [{ id: TEACHER }] }]);
    expect(await open("s1")).toEqual([]);
    const body = { teacherId: TEACHER, answers: [{ questionId: rating.id, rating: 4 }] };
    expect((await submit("s1", id, body)).body.error.code).toBe("NOT_MY_TEACHER");
    // Класс — из учётки, а не из тела запроса
    expect((await submit("s1", id, { ...body, group: "10-А" })).status).toBe(400);
    expect((await submit("s0", id, body)).status).toBe(201);
  });

  it("пул вопросов: добавление, правка, удаление, проверка ввода", async () => {
    const { admin } = setup();
    const question = { kind: "RATING", text: "Темп", textEn: "", isDefault: true };
    const created = await admin("post", "/questions", question);
    expect([created.status, created.body.data]).toEqual([201, { ...question, textEn: null, id: expect.any(String) }]);
    const path = `/questions/${created.body.data.id}`;
    expect((await admin("put", path, { ...question, text: "Темп урока" })).body.data.text).toBe("Темп урока");
    expect((await admin("get", "/questions")).body.data).toHaveLength(1);
    for (const bad of [{ ...question, text: " " }, { ...question, kind: "YESNO" }, { ...question, id: OTHER }, { kind: "TEXT", text: "Без признака" }]) {
      expect((await admin("post", "/questions", bad)).status).toBe(400);
    }
    expect((await admin("put", "/questions/1", question)).status).toBe(400);
    expect((await admin("delete", path)).status).toBe(200);
    expect((await admin("delete", path)).body.error.code).toBe("SURVEY_QUESTION_NOT_FOUND");
  });
});
