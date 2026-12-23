/** BE-156: ученик начисления — активный STUDENT этого Дома; одинаковое начисление подряд не дублируется. */
import request from "supertest";
import express from "express";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const NORTH_STUDENT = "c4b18c64-42b7-4c07-b352-7f7229a4e99a";
const UNKNOWN = "0c0f7e0e-6f0a-4b7c-8d6e-2f6d3a1b9c11";
const AWARD = { house: "NORTH", points: 10, category: "SPORTS", reason: "Эстафета" };

const bearer = (userId: string) => ({
  Authorization: `Bearer ${signToken({ userId, email: "t@primakov.school", role: "TEACHER", permissions: [] })}`,
});

function createApp() {
  const repo = new MockHouseRepository([{ id: NORTH_STUDENT, house: "NORTH" }]);
  const app = express();
  app.use(express.json());
  app.use("/api/houses", houseRoutes(repo));
  app.use(errorHandlerMiddleware);
  const award = (body: object, teacher = "teacher-1") =>
    request(app).post("/api/houses/award").set(bearer(teacher)).send(body);
  const saved = () => repo.getRecentTransactions(100);
  return { award, saved };
}

describe("POST /api/houses/award: ученик (BE-156)", () => {
  it("ученик этого Дома → 200", async () => {
    const { award, saved } = createApp();

    expect((await award({ ...AWARD, studentId: NORTH_STUDENT })).status).toBe(200);
    expect(await saved()).toHaveLength(1);
  });

  it.each([
    ["ученик другого Дома", { ...AWARD, house: "SOUTH", studentId: NORTH_STUDENT }],
    ["не ученик или неизвестный id", { ...AWARD, studentId: UNKNOWN }],
  ])("%s → 400, ничего не записано", async (_name, body) => {
    const { award, saved } = createApp();

    const res = await award(body);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Student not found in this house");
    expect(await saved()).toHaveLength(0);
  });
});

describe("POST /api/houses/award: повторная отправка (BE-156)", () => {
  afterEach(() => jest.useRealTimers());

  it("двойной клик: второй ответ 409, начисление одно", async () => {
    const { award, saved } = createApp();

    const first = await award(AWARD);
    const second = await award(AWARD);

    expect([first.status, second.status]).toEqual([200, 409]);
    expect(await saved()).toHaveLength(1);
  });

  it.each([
    ["другие баллы", { ...AWARD, points: 11 }, "teacher-1"],
    ["другая причина", { ...AWARD, reason: "Кросс" }, "teacher-1"],
    ["другая категория", { ...AWARD, category: "CULTURE" }, "teacher-1"],
    ["другой Дом", { ...AWARD, house: "EAST" }, "teacher-1"],
    ["указан ученик", { ...AWARD, studentId: NORTH_STUDENT }, "teacher-1"],
    ["другой начисливший", AWARD, "teacher-2"],
  ])("%s — отдельное начисление", async (_name, body, teacher) => {
    const { award, saved } = createApp();
    await award(AWARD);

    expect((await award(body, teacher)).status).toBe(200);
    expect(await saved()).toHaveLength(2);
  });

  it("через минуту такое же начисление принимается", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask"], now: new Date("2026-10-01T09:00:00.000Z") });
    const { award, saved } = createApp();
    await award(AWARD);

    jest.setSystemTime(new Date("2026-10-01T09:00:59.000Z"));
    expect((await award(AWARD)).status).toBe(409);
    jest.setSystemTime(new Date("2026-10-01T09:01:00.000Z"));
    expect((await award(AWARD)).status).toBe(200);
    expect(await saved()).toHaveLength(2);
  });
});
