/** BE-153: ДЗ урока, созданного в админке, появляется в дедлайнах учеников класса. */
import express from "express";
import request from "supertest";
import { randomUUID } from "crypto";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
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
  return { app, deadlines, student, other, addLesson, deadlinesOf };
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
