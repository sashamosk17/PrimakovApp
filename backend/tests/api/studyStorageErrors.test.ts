/**
 * BE-142: сбой хранилища в расписании и оценках — 500 INTERNAL_ERROR без текста;
 * неверная дата — 400, нет доступа — 403.
 */
import request from "supertest";
import express from "express";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { gradeRoutes } from "../../src/presentation/routes/gradeRoutes";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { TEACHER_1, USER_1, withUuidIds } from "../helpers/uuidIds";

const INTERNAL_ERROR = { status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } };
const DB_ERROR = 'invalid input syntax for type uuid: "secret"';

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: USER_1, email: "user@primakov.school", role, permissions: [] })}`,
});
const CSV = { csvData: "10-А;Петров Иван;Алгебра;5" };

function createContext() {
  const grades = new MockGradeRepository();
  const schedules = new MockScheduleRepository();
  const users = withUuidIds(new MockUserRepository(), "users");
  const app = express();
  app.use(express.json());
  app.use("/api/grades", gradeRoutes(grades, schedules, users));
  app.use("/api/admin", adminRoutes({
    userRepository: users, gradeRepository: grades,
    requestRepository: new MockRequestRepository(), ratingRepository: new MockRatingRepository(),
  }));
  app.use("/api/schedule", scheduleRoutes(schedules, users));
  app.use(errorHandlerMiddleware);
  return { app, grades, schedules, users };
}
type Context = ReturnType<typeof createContext>;
type Case = ["get" | "post", string, string, Role, object | undefined, (c: Context) => jest.SpyInstance];

describe("Сбой хранилища: расписание и оценки (BE-142)", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  const scheduleCases: Case[] = [
    ["get", "/schedule/10A", "getScheduleByGroup", "TEACHER", undefined, (c) => jest.spyOn(c.schedules, "getScheduleByGroup")],
    ["get", "/schedule/10A/2026-12-22", "getScheduleByDate", "TEACHER", undefined, (c) => jest.spyOn(c.schedules, "getScheduleByDate")],
    ["get", `/schedule/user/${USER_1}/2026-12-22`, "getScheduleByUserId", "STUDENT", undefined, (c) => jest.spyOn(c.schedules, "getScheduleByUserId")],
    ["get", `/schedule/user/${TEACHER_1}/2026-12-22`, "users.findById", "STUDENT", undefined, (c) => jest.spyOn(c.users, "findById")],
    ["post", "/admin/grades/import", "users.findByRole", "ADMIN", CSV, (c) => jest.spyOn(c.users, "findByRole")],
  ];
  const gradeCases: Case[] = [
    ["get", "/grades/my", "getStudentSummary", "STUDENT", undefined, (c) => jest.spyOn(c.grades, "getStudentSummary")],
    ["post", "/admin/grades/import", "replaceImported", "ADMIN", CSV, (c) => jest.spyOn(c.grades, "replaceImported")],
  ];

  it.each([...scheduleCases, ...gradeCases])("%s %s: исключение %s → 500 без текста", async (method, path, _name, role, body, spyOn) => {
    const context = createContext();
    const spy = spyOn(context).mockRejectedValue(new Error(DB_ERROR));

    const res = await request(context.app)[method](`/api${path}`).set(auth(role)).send(body);

    expect(spy).toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR);
  });

  it.each(scheduleCases)("%s %s: Result.fail из %s → 500 без текста", async (method, path, _name, role, body, spyOn) => {
    const context = createContext();
    spyOn(context).mockResolvedValue(Result.fail(DB_ERROR));

    const res = await request(context.app)[method](`/api${path}`).set(auth(role)).send(body);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR);
  });

  it.each([
    ["/schedule/10A/2026-13-45", "TEACHER"],
    [`/schedule/user/${USER_1}/not-a-date`, "STUDENT"],
  ] as Array<[string, Role]>)("GET %s: неверная дата → 400, до хранилища не доходит", async (path, role) => {
    const context = createContext();
    const byDate = jest.spyOn(context.schedules, "getScheduleByDate");
    const byUser = jest.spyOn(context.schedules, "getScheduleByUserId");

    const res = await request(context.app).get(`/api${path}`).set(auth(role));

    expect(res.status).toBe(400);
    expect(byDate).not.toHaveBeenCalled();
    expect(byUser).not.toHaveBeenCalled();
  });

  it.each(["period=1&period=2", "period[]=1", "period[a]=1"])("GET /grades/my?%s: период не строка → 400", async (query) => {
    const context = createContext();
    const spy = jest.spyOn(context.grades, "getStudentSummary");

    const res = await request(context.app).get(`/api/grades/my?${query}`).set(auth("STUDENT"));

    expect(res.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});
