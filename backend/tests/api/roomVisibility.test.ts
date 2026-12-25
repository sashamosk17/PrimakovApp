import express from "express";
import request from "supertest";
import { Room } from "../../src/domain/repositories/IRoomRepository";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Room as LessonRoom } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockRoomRepository } from "../../src/infrastructure/database/memory/MockRoomRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { roomRoutes } from "../../src/presentation/routes/roomRoutes";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { USER_1, withUuidIds } from "../helpers/uuidIds";

const auth = (role: Role) => ({ Authorization: `Bearer ${signToken({ userId: USER_1, email: "u@primakov.school", role, permissions: [] })}` });
const room = (id: string, building: string, number: string, fields: Partial<Room> = {}): Room => ({
  id, building, number, floor: 1, isActive: true, access: "all", isDemo: false, createdAt: new Date(0), updatedAt: new Date(0), ...fields,
});
const ROOMS = [
  room("demo", "DEMO-1", "V1", { isDemo: true }),
  room("c", "ZC", "V1"),
  room("b", "ZB", "V1"),
  room("secret", "ZA", "V1", { access: "staff" }),
];

describe("Видимость кабинетов", () => {
  async function createApp(demoMode: boolean) {
    const rooms = new MockRoomRepository();
    for (const item of ROOMS) await rooms.save(item);
    const app = express();
    app.use("/api/rooms", roomRoutes(rooms, { demoMode }));
    app.use(errorHandlerMiddleware);
    return async (path: string, role: Role) => (await request(app).get(`/api/rooms${path}`).set(auth(role)));
  }
  const ids = (body: { data: Room[] }) => body.data.filter((r) => r.number === "V1").map((r) => r.id).sort();

  it.each<[Role, boolean, string[]]>([
    ["STUDENT", false, ["b", "c"]], ["STUDENT", true, ["b", "c", "demo"]],
    ["TEACHER", false, ["b", "c", "secret"]], ["STAFF", true, ["b", "c", "demo", "secret"]],
  ])("%s, DEMO_MODE=%s: список", async (role, demoMode, expected) => {
    expect(ids((await (await createApp(demoMode))("", role)).body)).toEqual(expected);
  });

  it("служебные и демо скрыты и при запросе по корпусу, этажу и номеру", async () => {
    const get = await createApp(false);
    for (const building of ["ZA", "DEMO-1"]) {
      expect((await get(`/building/${building}`, "STUDENT")).body.data).toEqual([]);
      expect((await get(`/building/${building}/floor/1`, "STUDENT")).body.data).toEqual([]);
      expect((await get(`/V1?building=${building}`, "STUDENT")).status).toBe(404);
    }
  });

  it("одинаковые номера: сначала недемонстрационный, затем по корпусу; building уточняет", async () => {
    const get = await createApp(true);
    expect((await get("/V1", "STUDENT")).body.data.id).toBe("b");
    expect((await get("/V1", "TEACHER")).body.data.id).toBe("secret");
    expect((await get("/V1?building=ZC", "STUDENT")).body.data.id).toBe("c");
    expect((await get("/V1?building=DEMO-1", "STUDENT")).body.data.id).toBe("demo");
    expect((await get("/V1?building=НЕТ", "STUDENT")).status).toBe(404);
    expect((await get("/V1?building=a&building=b", "STUDENT")).status).toBe(400);
  });
});

describe("Расписание: building и roomId", () => {
  const DATE = "2026-11-02";
  const lesson = (id: string, building: string) =>
    new Lesson(id, id, "", TimeSlot.create("09:00", "09:45").value, LessonRoom.create("V1", building, 1).value, 1);

  async function lessonsFor(role: Role, demoMode: boolean, options: { withRooms?: boolean; fail?: boolean } = {}) {
    const { withRooms = true, fail = false } = options;
    const schedules = new MockScheduleRepository();
    const lessons = [["l-b", "ZB"], ["l-secret", "ZA"], ["l-demo", "DEMO-1"], ["l-none", "ZQ"]].map(([id, building]) => lesson(id, building));
    jest.spyOn(schedules, "getScheduleByDate").mockResolvedValue(Result.ok(new Schedule("s", "G", new Date(`${DATE}T00:00:00Z`), lessons, new Date(0))));
    const rooms = new MockRoomRepository();
    for (const item of ROOMS) await rooms.save(item);
    rooms.publishOnPlan(ROOMS.map((item) => item.id));
    const find = jest.spyOn(rooms, "findOnPublishedPlans");
    if (fail) find.mockResolvedValue(Result.fail("db down"));
    const app = express();
    app.use("/api/schedule", scheduleRoutes(schedules, withUuidIds(new MockUserRepository(), "users"), withRooms ? { roomRepository: rooms, demoMode } : undefined));
    app.use(errorHandlerMiddleware);
    const res = await request(app).get(`/api/schedule/G/${DATE}`).set(auth(role));
    expect(res.status).toBe(200);
    return { lessons: res.body.data.lessons as { id: string; building: string; roomId?: string }[], find };
  }
  const idsOf = (lessons: { id: string; roomId?: string }[]) => Object.fromEntries(lessons.map((l) => [l.id, l.roomId]));

  it("roomId — только по точному корпусу; одним запросом на расписание", async () => {
    const { lessons, find } = await lessonsFor("TEACHER", true);
    expect(idsOf(lessons)).toEqual({ "l-b": "b", "l-secret": "secret", "l-demo": "demo", "l-none": undefined });
    expect(lessons.map((l) => l.building)).toEqual(["ZB", "ZA", "DEMO-1", "ZQ"]);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("без DEMO_MODE демо-кабинет не связывается", async () => {
    expect(idsOf((await lessonsFor("TEACHER", false)).lessons)["l-demo"]).toBeUndefined();
  });

  it("без репозитория кабинетов и при его сбое расписание отдаётся без roomId", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    for (const options of [{ withRooms: false }, { fail: true }]) {
      const { lessons } = await lessonsFor("TEACHER", true, options);
      expect(lessons).toHaveLength(4);
      expect(lessons.every((l) => l.building && !("roomId" in l))).toBe(true);
    }
    jest.restoreAllMocks();
  });
});
