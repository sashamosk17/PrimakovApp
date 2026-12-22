/** BE-206, BE-232: заявки на выезд — горизонт, длительность, число нерассмотренных на ученика и частота. */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

// 00:30 МСК 3 ноября: в UTC ещё 2 ноября
beforeEach(() => freezeTime("2026-11-02T21:30:00Z"));
afterEach(() => jest.useRealTimers());

function setup() {
  const repo = new MockBoardingRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo));
  app.use(errorHandlerMiddleware);
  const post = (departureDate: string, returnDate: string, userId = "student-1") =>
    request(app)
      .post("/api/boarding/leave-request")
      .set("Authorization", `Bearer ${signToken({ userId, email: "s@primakov.school", role: "STUDENT", permissions: [] })}`)
      .send({ departureDate, returnDate, transportType: "PARENTS" });
  /** Заявка на один день ноября; разные дни не пересекаются. */
  const postDay = (day: number, userId?: string) => {
    const date = `2026-11-${String(day).padStart(2, "0")}`;
    return post(date, date, userId);
  };
  const saved = () => repo.getLeaveRequests({ limit: 100 });
  return { repo, post, postDay, saved };
}

describe("POST /api/boarding/leave-request: горизонт и длительность (BE-206)", () => {
  it.each([
    ["выезд ровно через 180 дней", "2027-05-02T00:30:00", "2027-05-03T00:30:00"],
    ["ровно 100 дней", "2026-11-06T17:00:00", "2027-02-14T17:00:00"],
    ["100 календарных дней датами", "2026-11-06", "2027-02-13"],
  ])("200: %s", async (_name, departure, returns) => {
    const { post } = setup();

    expect((await post(departure, returns)).status).toBe(200);
  });

  it("200: летние каникулы целиком", async () => {
    freezeTime("2026-05-20T09:00:00Z");
    const { post } = setup();

    expect((await post("2026-05-25", "2026-08-31")).status).toBe(200);
  });

  it.each([
    ["возвращение сегодня, но уже прошло", "2026-11-03T00:00:00", "2026-11-03T00:30:00", "Return date must be in the future"],
    ["выезд на секунду позже 180 дней", "2027-05-02T00:30:01", "2027-05-03T00:30:00", "Departure date must be within 180 days from now"],
    ["на секунду дольше 100 дней", "2026-11-06T17:00:00", "2027-02-14T17:00:01", "Leave must not be longer than 100 days"],
    ["101 календарный день датами", "2026-11-06", "2027-02-14", "Leave must not be longer than 100 days"],
    ["возвращение в 9999 году", "2026-11-06", "9999-12-31", "Leave must not be longer than 100 days"],
  ])("400: %s", async (_name, departure, returns, message) => {
    const { post, saved } = setup();

    const res = await post(departure, returns);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: "error", error: { message } });
    expect(await saved()).toHaveLength(0);
  });
});

describe("POST /api/boarding/leave-request: не короче часа (BE-232)", () => {
  it.each([
    ["ровно час в будущем", "2026-11-06T17:00:00", "2026-11-06T18:00:00"],
    ["выезд уже начался, до возвращения ровно час", "2026-11-03T00:00:00", "2026-11-03T01:30:00"],
    ["сегодняшний день датами", "2026-11-03", "2026-11-03"],
  ])("200: %s", async (_name, departure, returns) => {
    const { post } = setup();

    expect((await post(departure, returns)).status).toBe(200);
  });

  it.each([
    ["миллисекунда", "2026-11-06T17:00:00.000", "2026-11-06T17:00:00.001"],
    ["на секунду меньше часа", "2026-11-06T17:00:00", "2026-11-06T17:59:59"],
    ["выезд уже начался, до возвращения секунда", "2026-11-03T00:00:00", "2026-11-03T00:30:01"],
    ["длиннее часа, но до возвращения меньше часа", "2026-11-03T00:00:00", "2026-11-03T01:29:59"],
  ])("400: %s", async (_name, departure, returns) => {
    const { post, saved } = setup();

    const res = await post(departure, returns);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      status: "error",
      error: { message: "Leave must last at least 60 minutes, counting from now if it has already started" },
    });
    expect(await saved()).toHaveLength(0);
  });
});

describe("POST /api/boarding/leave-request: не больше 5 нерассмотренных (BE-206)", () => {
  it("5-я заявка сохраняется, 6-я — 409 LEAVE_PENDING_LIMIT, другой ученик не затронут", async () => {
    const { postDay, saved } = setup();
    for (const day of [5, 6, 7, 8, 9]) expect((await postDay(day)).status).toBe(200);

    const sixth = await postDay(10);

    expect(sixth.status).toBe(409);
    expect(sixth.body).toEqual({
      status: "error",
      error: {
        code: "LEAVE_PENDING_LIMIT",
        message: "Нельзя иметь больше 5 нерассмотренных заявок на выезд. Дождитесь решения воспитателя",
      },
    });
    expect(await saved()).toHaveLength(5);
    expect((await postDay(10, "student-2")).status).toBe(200);
  });

  it("при пяти нерассмотренных повтор той же заявки — по-прежнему пересечение", async () => {
    const { postDay } = setup();
    for (const day of [5, 6, 7, 8, 9]) await postDay(day);

    const repeated = await postDay(9);

    expect(repeated.status).toBe(409);
    expect(repeated.body.error.message).toBe("Leave request overlaps an existing one");
  });

  it.each(["APPROVED", "REJECTED"] as const)("заявка с решением %s не считается", async (decision) => {
    const { repo, postDay } = setup();
    const first = await postDay(5);
    for (const day of [6, 7, 8, 9]) await postDay(day);
    await repo.updateLeaveRequestStatus(first.body.data.id, decision, "staff-1", new Date());

    expect((await postDay(10)).status).toBe(200);
    expect((await postDay(11)).status).toBe(409);
  });

  it("просроченная заявка не считается с момента возвращения", async () => {
    const { postDay } = setup();
    for (const day of [5, 6, 7, 8, 9]) await postDay(day);

    freezeTime("2026-11-05T23:59:59+03:00");
    expect((await postDay(10)).status).toBe(409);
    freezeTime("2026-11-06T00:00:00+03:00");
    expect((await postDay(10)).status).toBe(200);
  });
});

describe("POST /api/boarding/leave-request: частота (BE-206)", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it("31-й запрос за минуту — 429, в том числе если прежние не прошли валидацию", async () => {
    const { post, postDay, saved } = setup();
    for (let i = 0; i < 30; i += 1) expect((await post("не дата", "не дата")).status).toBe(400);

    const res = await postDay(5);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(await saved()).toHaveLength(0);
  });

  it("лимит — на пользователя: сосед с того же IP не затронут, новый токен счётчик не сбрасывает (BE-232)", async () => {
    const { post, postDay } = setup();
    for (let i = 0; i < 30; i += 1) await post("не дата", "не дата", "spammer");
    freezeTime("2026-11-02T21:30:05Z"); // другой iat — другой токен

    expect((await postDay(5, "spammer")).status).toBe(429);
    expect((await postDay(5, "neighbour")).status).toBe(200);
  });
});
