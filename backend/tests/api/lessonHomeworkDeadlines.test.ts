/** BE-153: ДЗ урока, созданного в админке, появляется в дедлайнах учеников класса. */
import express from "express";
import request from "supertest";
import { randomUUID } from "crypto";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { waitForPendingAudits } from "../../src/presentation/middleware/auditMiddleware";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { signToken } from "../../src/shared/utils/jwt";
import { Result } from "../../src/shared/Result";

const SCHEDULE_ID = "7d0f3c52-6c0a-4a52-9a34-1f1f6f1f0a01";

const bearer = (userId: string, role: Role) =>
  `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] })}`;

const makeUser = (id: string, role: Role, groupName?: string) =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("unused-hash"), "Имя", "Фамилия", role,
    new Date("2026-01-01"), undefined, true, undefined, undefined, false, undefined, groupName);

async function createApp() {
  const users = new MockUserRepository();
  const schedules = new MockScheduleRepository();
  const deadlines = new MockDeadlineRepository({ schedules, users });
  const audit = new MockAuditRepository();
  const teacherId = randomUUID();
  const student = randomUUID();
  const other = randomUUID();
  await users.save(makeUser(teacherId, "TEACHER"));
  await users.save(makeUser(student, "STUDENT", "10-Ф"));
  await users.save(makeUser(other, "STUDENT", "11-Ф"));
  await schedules.save(new Schedule(SCHEDULE_ID, "10-Ф", new Date("2020-10-01T00:00:00.000Z"), [], new Date("2020-09-01")));

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    scheduleRepository: schedules,
    deadlineRepository: deadlines,
    auditRepository: audit,
  }));
  app.use("/api/deadlines", deadlineRoutes(deadlines));
  app.use(errorHandlerMiddleware);

  const addLesson = (extra: object = {}, role: Role = "ADMIN") =>
    request(app).post("/api/admin/schedules/lessons").set("Authorization", bearer("admin-1", role)).send({
      scheduleId: SCHEDULE_ID, subject: "Алгебра", teacherId, startTime: "09:00", endTime: "09:45", roomNumber: "915",
      homeworkDescription: " № 412 ", ...extra,
    });
  const deadlinesOf = async (userId: string) =>
    (await request(app).get("/api/deadlines").set("Authorization", bearer(userId, "STUDENT"))).body.data;
  const setHomework = (lessonId: string, body: object, role: Role = "ADMIN") =>
    request(app).patch(`/api/admin/schedules/lessons/${lessonId}/homework`).set("Authorization", bearer("admin-1", role)).send(body);
  return { app, schedules, deadlines, audit, teacherId, student, other, addLesson, setHomework, deadlinesOf };
}

describe("ДЗ урока → дедлайны (BE-153)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("ученик класса видит дедлайн в формате, который разбирает приложение, другой класс — нет", async () => {
    const { addLesson, deadlinesOf, student, other } = await createApp();

    expect((await addLesson()).status).toBe(201);

    const list = await deadlinesOf(student);
    expect(list).toHaveLength(1);
    // Обязательные строки Deadline.fromJson (flutter/lib/models/api_models.dart)
    expect(list[0]).toMatchObject({
      id: expect.any(String),
      title: "Алгебра: Домашнее задание",
      description: "№ 412",
      dueDate: "2020-10-08T15:00:00.000Z",
      userId: student,
      status: "PENDING",
      subject: "Алгебра",
      createdAt: expect.any(String),
    });
    expect(await deadlinesOf(other)).toEqual([]);
  });

  it("ученик отмечает автодедлайн выполненным, чужой — 404", async () => {
    const { app, addLesson, deadlinesOf, student, other } = await createApp();
    await addLesson();
    const [deadline] = await deadlinesOf(student);
    const complete = (userId: string) =>
      request(app).patch(`/api/deadlines/${deadline.id}/complete`)
        .set("Authorization", bearer(userId, "STUDENT")).send({ status: "COMPLETED" });

    expect((await complete(other)).status).toBe(404);
    const res = await complete(student);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("COMPLETED");
  });

  it("урок без ДЗ не создаёт дедлайнов", async () => {
    const { addLesson, deadlinesOf, student } = await createApp();

    expect((await addLesson({ homeworkDescription: "   " })).status).toBe(201);

    expect(await deadlinesOf(student)).toEqual([]);
  });

  it.each([
    ["отказ", () => Promise.resolve(Result.fail<never>("Storage failure"))],
    ["исключение", () => Promise.reject(new Error("db down"))],
  ])("сбой синхронизации (%s) пишется в лог, урок сохранён, ответ прежний", async (_name, failure) => {
    const { addLesson, deadlines } = await createApp();
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(deadlines, "syncLessonHomework").mockImplementation(failure);

    const res = await addLesson();

    expect(res.status).toBe(201);
    expect(res.body.data.homeworkDescription).toBe(" № 412 ");
    expect(log).toHaveBeenCalled();
  });

  it("ученик не может создать урок с ДЗ", async () => {
    const { addLesson, deadlinesOf, student } = await createApp();

    expect((await addLesson({}, "STUDENT")).status).toBe(403);

    expect(await deadlinesOf(student)).toEqual([]);
  });
});

describe("PATCH /admin/schedules/lessons/:id/homework (BE-256)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("меняет ДЗ и дедлайны, пустой текст и null убирают их", async () => {
    const { addLesson, setHomework, deadlinesOf, student } = await createApp();
    const id = (await addLesson()).body.data.id;
    const [before] = await deadlinesOf(student);

    const res = await setHomework(id, { homeworkDescription: " № 500 " });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id, hasHomework: true, homeworkDescription: "№ 500", deadlines: { created: 0, updated: 1, removed: 0 },
    });
    expect(await deadlinesOf(student)).toEqual([expect.objectContaining({ id: before.id, description: "№ 500" })]);

    const cleared = await setHomework(id, { homeworkDescription: "  " });
    expect(cleared.body.data).toEqual({
      id, hasHomework: false, homeworkDescription: null, deadlines: { created: 0, updated: 0, removed: 1 },
    });
    expect(await deadlinesOf(student)).toEqual([]);
    expect((await setHomework(id, { homeworkDescription: null })).status).toBe(200);
  });

  it("задаёт ДЗ уроку, созданному без него", async () => {
    const { addLesson, setHomework, deadlinesOf, student } = await createApp();
    const id = (await addLesson({ homeworkDescription: undefined })).body.data.id;

    expect((await setHomework(id, { homeworkDescription: "§ 3" })).body.data.deadlines.created).toBe(1);

    expect((await deadlinesOf(student))[0].description).toBe("§ 3");
  });

  it("сбой синхронизации: ДЗ сохранено, deadlines — null, повтор запроса её завершает", async () => {
    const { addLesson, setHomework, deadlines, deadlinesOf, student } = await createApp();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const id = (await addLesson()).body.data.id;
    jest.spyOn(deadlines, "syncLessonHomework").mockResolvedValueOnce(Result.fail("db down"));

    const failed = await setHomework(id, { homeworkDescription: "§ 3" });
    expect(failed.status).toBe(200);
    expect(failed.body.data).toMatchObject({ homeworkDescription: "§ 3", deadlines: null });
    expect((await deadlinesOf(student))[0].description).toBe("№ 412");

    expect((await setHomework(id, { homeworkDescription: "§ 3" })).body.data.deadlines.updated).toBe(1);
    expect((await deadlinesOf(student))[0].description).toBe("§ 3");
  });

  it.each(["STUDENT", "TEACHER", "STAFF"] as const)("%s — 403, ДЗ не меняется", async (role) => {
    const { addLesson, setHomework, deadlinesOf, student } = await createApp();
    const id = (await addLesson()).body.data.id;

    expect((await setHomework(id, { homeworkDescription: "взлом" }, role)).status).toBe(403);

    expect((await deadlinesOf(student))[0].description).toBe("№ 412");
  });

  it("без токена — 401, неизвестный урок — 404, неверный id и тело — 400", async () => {
    const { app, addLesson, setHomework } = await createApp();
    const id = (await addLesson()).body.data.id;

    expect((await request(app).patch(`/api/admin/schedules/lessons/${id}/homework`).send({ homeworkDescription: "x" })).status).toBe(401);
    expect((await setHomework(randomUUID(), { homeworkDescription: "x" })).status).toBe(404);
    expect((await setHomework("abc", { homeworkDescription: "x" })).status).toBe(400);
    for (const body of [{}, { homeworkDescription: 5 }, { homeworkDescription: "x".repeat(5001) }, { homeworkDescription: "x", teacherId: id }]) {
      expect((await setHomework(id, body)).status).toBe(400);
    }
  });

  it("аудит: действие и урок, без текста ДЗ", async () => {
    const { addLesson, setHomework, audit } = await createApp();
    const id = (await addLesson()).body.data.id;

    await setHomework(id, { homeworkDescription: "секретный текст" });
    await waitForPendingAudits();

    const records = (await audit.getRecent({})).value.filter((r) => r.entityId === id && r.action.startsWith("UPDATE_"));
    expect(records).toHaveLength(1);
    expect(records[0].userId).toBe("admin-1");
    expect(JSON.stringify(records)).not.toContain("секретный");
  });
});

describe("Срок ДЗ при изменении расписания (BE-256)", () => {
  afterEach(() => jest.restoreAllMocks());
  const NEXT_ID = "7d0f3c52-6c0a-4a52-9a34-1f1f6f1f0a02";
  const NO_NEXT = "2020-10-08T15:00:00.000Z";

  async function createWithNextDay() {
    const context = await createApp();
    await context.schedules.save(new Schedule(NEXT_ID, "10-Ф", new Date("2020-10-05T00:00:00.000Z"), [], new Date("2020-09-01")));
    await context.addLesson();
    const dueDates = async () => (await context.deadlinesOf(context.student)).map((d: { dueDate: string }) => d.dueDate);
    const addNext = (subject = "алгебра") =>
      context.addLesson({ scheduleId: NEXT_ID, subject, homeworkDescription: undefined });
    const remove = (lessonId: string) =>
      request(context.app).delete(`/api/admin/schedules/${NEXT_ID}/lessons/${lessonId}`).set("Authorization", bearer("admin-1", "ADMIN"));
    return { ...context, dueDates, addNext, remove };
  }

  it("добавленный следующий урок предмета приближает срок, удалённый — возвращает", async () => {
    const { dueDates, addNext, remove } = await createWithNextDay();
    expect(await dueDates()).toEqual([NO_NEXT]);

    const next = (await addNext()).body.data.id;
    expect(await dueDates()).toEqual(["2020-10-05T06:00:00.000Z"]);

    expect((await remove(next)).status).toBe(200);
    expect(await dueDates()).toEqual([NO_NEXT]);
  });

  it("урок другого предмета срок не меняет", async () => {
    const { dueDates, addNext } = await createWithNextDay();

    await addNext("Физика");

    expect(await dueDates()).toEqual([NO_NEXT]);
  });

  it("сбой пересчёта не мешает добавить и удалить урок", async () => {
    const { deadlines, addNext, remove } = await createWithNextDay();
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(deadlines, "findPreviousHomeworkLessonIds").mockRejectedValue(new Error("db down"));

    const added = await addNext();
    expect(added.status).toBe(201);
    expect((await remove(added.body.data.id)).status).toBe(200);
    expect(log).toHaveBeenCalledTimes(2);
  });
});
