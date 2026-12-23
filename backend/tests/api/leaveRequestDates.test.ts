/** BE-154: даты заявки на выезд — строгий ISO, выезд не раньше сегодня по МСК, без пересечений. */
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
  const saved = () => repo.getLeaveRequests({ limit: 100 });
  return { repo, post, saved };
}

describe("POST /api/boarding/leave-request: даты (BE-154)", () => {
  it.each([
    ["не ISO", "Nov 6, 2026", "Nov 8, 2026"],
    ["только год", "2027", "2028"],
    ["несуществующий день", "2027-02-30T10:00:00", "2027-03-05T10:00:00"],
    ["возвращение в момент выезда", "2026-11-06T17:00:00", "2026-11-06T17:00:00"],
    ["возвращение раньше выезда с учётом смещения", "2026-11-06T17:00:00", "2026-11-06T16:00:00+05:00"],
  ])("400 VALIDATION_ERROR: %s", async (_name, departure, returns) => {
    const { post, saved } = setup();

    const res = await post(departure, returns);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await saved()).toHaveLength(0);
  });

  it.each([
    ["вчера по МСК, хотя по UTC сегодня", "2026-11-02T23:59:59", "2026-11-05T10:00:00"],
    ["вчера датой", "2026-11-02", "2026-11-05"],
    ["первый век", "0005-01-01", "2026-11-05"],
  ])("400, если выезд в прошлом: %s", async (_name, departure, returns) => {
    const { post, saved } = setup();

    const res = await post(departure, returns);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Departure date must not be in the past");
    expect(await saved()).toHaveLength(0);
  });

  it.each([
    ["сегодня по МСК, раньше текущего времени", "2026-11-03T00:00:00", "2026-11-05T10:00:00"],
    ["один день датой", "2026-11-03", "2026-11-03"],
    ["мобильный клиент, микросекунды", "2026-11-05T00:30:00.123456", "2026-11-07T00:30:00.123456"],
  ])("200, строка сохраняется как прислана: %s", async (_name, departure, returns) => {
    const { post } = setup();

    const res = await post(departure, returns);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ departureDate: departure, returnDate: returns, status: "PENDING" });
  });
});

describe("POST /api/boarding/leave-request: пересечения (BE-154)", () => {
  const FIRST = ["2026-11-06T17:00:00", "2026-11-08T20:00:00"] as const;

  it.each([
    ["та же заявка повторно", ...FIRST],
    ["внутри", "2026-11-07T10:00:00", "2026-11-07T12:00:00"],
    ["частично, в UTC", "2026-11-08T16:59:00Z", "2026-11-09T10:00:00Z"],
    ["последний день датой", "2026-11-08", "2026-11-08"],
  ])("409: %s", async (_name, departure, returns) => {
    const { post, saved } = setup();
    expect((await post(...FIRST)).status).toBe(200);

    const res = await post(departure, returns);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe("Leave request overlaps an existing one");
    expect(await saved()).toHaveLength(1);
  });

  it("одобренная заявка тоже мешает, отклонённая — нет", async () => {
    const { repo, post } = setup();
    const first = await post(...FIRST);
    await repo.updateLeaveRequestStatus(first.body.data.id, "REJECTED", "staff-1", new Date());

    const second = await post(...FIRST);
    expect(second.status).toBe(200);
    await repo.updateLeaveRequestStatus(second.body.data.id, "APPROVED", "staff-1", new Date());

    expect((await post(...FIRST)).status).toBe(409);
  });

  it("встык и у другого ученика — можно", async () => {
    const { post } = setup();
    await post(...FIRST);

    expect((await post("2026-11-08T20:00:00", "2026-11-09T20:00:00")).status).toBe(200);
    expect((await post(...FIRST, "student-2")).status).toBe(200);
  });
});
