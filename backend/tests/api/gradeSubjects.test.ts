/**
 * FL-75: в успеваемости ученика — все предметы его класса из расписания, в том числе без оценок;
 * чужие оценки и предметы чужого класса не отдаются.
 */
import express from "express";
import request from "supertest";
import { Grade } from "../../src/domain/entities/Grade";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { gradeRoutes } from "../../src/presentation/routes/gradeRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const STUDENT = "11111111-1111-4111-8111-111111111111";
const CLASSMATE = "22222222-2222-4222-8222-222222222222";
const NEWCOMER = "33333333-3333-4333-8333-333333333333";
const TEACHER = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-22T09:00:00.000Z");

const account = (id: string, role: Role, groupName?: string) =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("$2b$10$hashedpasswordplaceholder1234567890"),
    "Имя", "Фамилия", role, NOW, undefined, true, undefined, undefined, false, undefined, groupName);

const lessons = (subjects: string[]) =>
  subjects.map((subject, i) => new Lesson(`${subject}-${i}`, subject, TEACHER,
    TimeSlot.create(`1${i}:00`, `1${i}:45`).value, Room.create("305", "A", 3).value, 3, false));

const schedule = (groupId: string, day: string, subjects: string[]) =>
  new Schedule(`${groupId}-${day}`, groupId, new Date(`${day}T00:00:00.000Z`), lessons(subjects), NOW);

const grade = (id: string, studentId: string, subject: string, value: number, period = "1 триместр") =>
  new Grade(id, studentId, subject, subject, value, 1, "2026-10-10", period);

async function createContext() {
  const [grades, schedules, users] = [new MockGradeRepository(), new MockScheduleRepository(), new MockUserRepository()];
  await users.save(account(STUDENT, "STUDENT", "7-Щ"));
  await users.save(account(CLASSMATE, "STUDENT", "7-Щ"));
  await users.save(account(NEWCOMER, "STUDENT"));
  await users.save(account(TEACHER, "TEACHER", "7-Щ"));
  await schedules.save(schedule("7Щ", "2026-12-21", ["Физика", "алгебра ", "Биология"]));
  await schedules.save(schedule("7-Щ", "2026-09-01", ["Биология", "Демо: лекторий"]));
  await schedules.save(schedule("7-Щ", "2026-05-20", ["Природоведение"]));
  await schedules.save(schedule("7-Ы", "2026-12-21", ["Астрономия"]));
  await grades.saveBatch([
    grade("g1", STUDENT, "Алгебра", 4), grade("g2", STUDENT, "Музыка", 5), grade("g3", CLASSMATE, "Физика", 2),
  ]);

  const app = express();
  app.use("/api/grades", gradeRoutes(grades, schedules, users, () => NOW));
  app.use(errorHandlerMiddleware);
  const get = (userId: string, role: Role = "STUDENT", query = "") =>
    request(app).get(`/api/grades/my${query}`)
      .set("Authorization", `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`);
  return { app, schedules, users, get };
}

const subjectsOf = (res: request.Response) => res.body.data.map((s: { subjectName: string }) => s.subjectName);

describe("GET /api/grades/my: предметы ученика (FL-75)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("сначала предметы с оценками, затем остальные предметы класса по алфавиту", async () => {
    const res = await (await createContext()).get(STUDENT);

    expect(res.status).toBe(200);
    expect(subjectsOf(res)).toEqual(["Алгебра", "Музыка", "Биология", "Физика"]);
    expect(res.body.data[0]).toMatchObject({ averageScore: 4, periodMark: 4 });
    expect(res.body.data[3]).toEqual({ subjectName: "Физика", grades: [], averageScore: 0, periodMark: null });
  });

  it("в периоде без оценок предметы остаются", async () => {
    const res = await (await createContext()).get(STUDENT, "STUDENT", `?period=${encodeURIComponent("3 триместр")}`);

    expect(subjectsOf(res)).toEqual(["алгебра", "Биология", "Физика"]);
    expect(res.body.data.flatMap((s: { grades: unknown[] }) => s.grades)).toEqual([]);
  });

  it("оценки одноклассника и id из запроса не попадают в ответ", async () => {
    const res = await (await createContext()).get(STUDENT, "STUDENT", `?studentId=${CLASSMATE}&userId=${CLASSMATE}`);

    const ids = res.body.data.flatMap((s: { grades: { studentId: string }[] }) => s.grades.map((g) => g.studentId));
    expect(new Set(ids)).toEqual(new Set([STUDENT]));
  });

  it("ученик без класса и учитель предметов расписания не получают", async () => {
    const { get } = await createContext();

    expect(subjectsOf(await get(NEWCOMER))).toEqual([]);
    expect(subjectsOf(await get(TEACHER, "TEACHER"))).toEqual([]);
  });

  it("без токена — 401", async () => {
    expect((await request((await createContext()).app).get("/api/grades/my")).status).toBe(401);
  });

  it.each(["schedules", "users"] as const)("сбой хранилища (%s) → 500 без текста", async (source) => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const context = await createContext();
    if (source === "users") jest.spyOn(context.users, "findById").mockResolvedValue(Result.fail("secret"));
    else jest.spyOn(context.schedules, "getGroupSubjects").mockResolvedValue(Result.fail("secret"));

    const res = await context.get(STUDENT);

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});
