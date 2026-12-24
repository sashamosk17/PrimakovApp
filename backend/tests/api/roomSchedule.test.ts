import express from "express";
import request from "supertest";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { Room } from "../../src/domain/repositories/IRoomRepository";
import { Room as LessonRoom } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockRoomRepository } from "../../src/infrastructure/database/memory/MockRoomRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { roomRoutes } from "../../src/presentation/routes/roomRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { USER_1 } from "../helpers/uuidIds";

const id = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`;
const OPEN = id(1), STAFF_ONLY = id(2), DEMO = id(3), OFF = id(4);
const room = (roomId: string, number: string, fields: Partial<Room> = {}): Room => ({
  id: roomId, building: "Z", number, floor: 1, isActive: true, access: "all", isDemo: false, createdAt: new Date(0), updatedAt: new Date(0), ...fields,
});
const lesson = (lessonId: string, subject: string, start: string, end: string, number = "V1", building = "Z") =>
  new Lesson(lessonId, subject, "t1", TimeSlot.create(start, end).value, LessonRoom.create(number, building, 1).value, 1, true, "Параграф 12", "Анна Петрова", "болеет");
const schedule = (group: string, date: string, lessons: Lesson[]) => new Schedule(`${group}-${date}`, group, new Date(date), lessons, new Date(0));

describe("GET /api/rooms/:id/schedule", () => {
  let schedules: MockScheduleRepository;
  let users: MockUserRepository;

  async function get(path: string, role: Role = "STUDENT", demoMode = false) {
    const rooms = new MockRoomRepository();
    for (const item of [room(OPEN, "V1"), room(STAFF_ONLY, "V2", { access: "staff" }), room(DEMO, "V3", { isDemo: true }), room(OFF, "V4", { isActive: false })]) await rooms.save(item);
    const app = express();
    app.use("/api/rooms", roomRoutes(rooms, { demoMode, schedule: { scheduleRepository: schedules, userRepository: users } }));
    app.use(errorHandlerMiddleware);
    const call = request(app).get(`/api/rooms${path}`);
    return call.set({ Authorization: `Bearer ${signToken({ userId: USER_1, email: "u@primakov.school", role, permissions: [] })}` });
  }
  const week = `/${OPEN}/schedule?from=2027-03-01&to=2027-03-07`;

  beforeEach(async () => {
    schedules = new MockScheduleRepository();
    users = new MockUserRepository();
    jest.spyOn(users, "findById").mockResolvedValue(Result.ok({ groupName: "10-А" } as User));
    await schedules.save(schedule("10-А", "2027-03-01", [lesson("l2", "Физика", "10:00", "10:45"), lesson("l1", "Алгебра", "09:00", "09:45"), lesson("x", "Химия", "11:00", "11:45", "V1", "Y")]));
    await schedules.save(schedule("11-Б", "2027-03-01", [lesson("l3", "Право", "12:00", "12:45")]));
    await schedules.save(schedule("11-Б", "2027-03-02", [lesson("l4", "Биология", "09:00", "09:45", "V9")]));
  });
  afterEach(() => jest.restoreAllMocks());

  it("ученик видит в кабинете только занятия своего класса и знает, что это не всё", async () => {
    const { status, body } = await get(week);
    expect(status).toBe(200);
    expect(body.data.scope).toBe("own");
    expect(body.data.days).toHaveLength(7);
    expect(body.data.days[0]).toEqual({
      date: "2027-03-01", hasSchedule: true,
      lessons: [
        { id: "l1", subject: "Алгебра", startTime: "09:00", endTime: "09:45", teacherName: "Анна Петрова" },
        { id: "l2", subject: "Физика", startTime: "10:00", endTime: "10:45", teacherName: "Анна Петрова" },
      ],
    });
    expect(body.data.days[1]).toEqual({ date: "2027-03-02", hasSchedule: false, lessons: [] });
    expect(JSON.stringify(body)).not.toMatch(/11-Б|Право|болеет|Параграф|t1/);
  });

  it("служебная метка вместо класса не показывается", async () => {
    await schedules.save(schedule("__unassigned__", "2027-03-03", [lesson("l9", "История", "09:00", "09:45")]));
    const { body } = await get(week, "TEACHER");
    expect(body.data.days[2].lessons).toEqual([{ id: "l9", subject: "История", startTime: "09:00", endTime: "09:45", teacherName: "Анна Петрова" }]);
  });

  it.each<Role>(["TEACHER", "STAFF", "ADMIN", "SUPERADMIN"])("%s видит занятия всех классов, без ДЗ и комментария к замене", async (role) => {
    const { body } = await get(week, role);
    expect(body.data.scope).toBe("all");
    expect(body.data.days[0].lessons.map((l: { subject: string; groupName: string }) => [l.subject, l.groupName])).toEqual([["Алгебра", "10-А"], ["Физика", "10-А"], ["Право", "11-Б"]]);
    expect(body.data.days[1]).toEqual({ date: "2027-03-02", hasSchedule: true, lessons: [] });
    expect(JSON.stringify(body)).not.toMatch(/болеет|Параграф/);
  });

  it("id ученика вместо класса в старых строках не раскрывается", async () => {
    await schedules.save(schedule(USER_1, "2027-03-03", [lesson("l5", "Музыка", "09:00", "09:45")]));
    const { body } = await get(week, "TEACHER");
    expect(body.data.days[2].lessons).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain(USER_1);
  });

  it("ученик без класса не видит ничего", async () => {
    jest.spyOn(users, "findById").mockResolvedValue(Result.ok({ groupName: undefined } as User));
    const { body } = await get(week);
    expect(body.data.days.every((d: { hasSchedule: boolean; lessons: unknown[] }) => !d.hasSchedule && d.lessons.length === 0)).toBe(true);
  });

  it("служебный кабинет для ученика, демо без DEMO_MODE и отключённый неотличимы от несуществующего", async () => {
    const range = "schedule?from=2027-03-01&to=2027-03-01";
    const answers = await Promise.all([STAFF_ONLY, DEMO, OFF, id(9)].map((r) => get(`/${r}/${range}`)));
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map((a) => JSON.stringify(a.body))).size).toBe(1);
    expect((await get(`/${STAFF_ONLY}/${range}`, "TEACHER")).status).toBe(200);
    expect((await get(`/${DEMO}/${range}`, "STUDENT", true)).status).toBe(200);
  });

  it.each([
    "/not-uuid/schedule?from=2027-03-01&to=2027-03-01", `/${OPEN}/schedule`, `/${OPEN}/schedule?from=2027-03-01&to=2027-02-28`,
    `/${OPEN}/schedule?from=2027-03-01&to=2027-03-15`, `/${OPEN}/schedule?from=2027-02-30&to=2027-03-01`,
  ])("неверный запрос %s — 400", async (path) => {
    expect((await get(path)).status).toBe(400);
  });

  it("без токена — 401, сбой хранилища — 500 без подробностей", async () => {
    const app = express();
    app.use("/api/rooms", roomRoutes(new MockRoomRepository(), { demoMode: true, schedule: { scheduleRepository: schedules, userRepository: users } }));
    app.use(errorHandlerMiddleware);
    expect((await request(app).get(`/api/rooms${week}`)).status).toBe(401);
    jest.spyOn(schedules, "getRoomLessons").mockResolvedValue(Result.fail("connection refused 10.0.0.1"));
    const failed = await get(week);
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).not.toContain("10.0.0.1");
  });
});
