/**
 * BE-81: `GET /boarding/admin/leave-requests` не отдаёт всю историю перемещений учеников —
 * по умолчанию все PENDING и заявки за последние 30 дней, не больше 100 записей.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { LeaveStatus, WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { GetLeaveRequestsUseCase } from "../../src/application/boarding/GetLeaveRequestsUseCase";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { freezeTime } from "../helpers/freezeTime";

const PATH = "/api/boarding/admin/leave-requests";
const DAY_MS = 24 * 60 * 60 * 1000;

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({
    userId: "44444444-4444-4444-8444-444444444444",
    email: "user@primakov.school",
    role,
    permissions: [],
  })}`,
});

const leave = (id: string, status: LeaveStatus, createdAt: Date, returnDate = "2026-10-04T19:00") =>
  new WeekendLeaveRequest(id, `student-${id}`, "2026-10-02T16:00", returnDate, "PARENTS", status, true, createdAt);

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe("GET /boarding/admin/leave-requests: фильтр и лимит (BE-81)", () => {
  let repo: MockBoardingRepository;
  let app: express.Express;

  const getIds = async (query: Record<string, string | number> = {}) => {
    const res = await request(app).get(PATH).query(query).set(auth("STAFF"));
    expect(res.status).toBe(200);
    return res.body.data.map((item: { id: string }) => item.id);
  };

  // Внутри выезда, который leave() задаёт по умолчанию: возвращение ещё не прошло (BE-183)
  beforeEach(async () => {
    freezeTime("2026-10-03T12:00:00.000Z");
    repo = new MockBoardingRepository();
    app = express();
    app.use("/api/boarding", boardingRoutes(repo));
    app.use(errorHandlerMiddleware);
    for (const item of [
      leave("approved-old", "APPROVED", daysAgo(60)),
      leave("pending-old", "PENDING", daysAgo(90)),
      leave("rejected-recent", "REJECTED", daysAgo(10)),
      leave("approved-recent", "APPROVED", daysAgo(5)),
      leave("pending-recent", "PENDING", daysAgo(20)),
    ]) {
      await repo.createLeaveRequest(item);
    }
  });

  afterEach(() => jest.useRealTimers());

  it("PENDING с прошедшим возвращением нет в списке по умолчанию, но есть по status=PENDING (BE-183)", async () => {
    await repo.createLeaveRequest(leave("expired", "PENDING", daysAgo(3), "2026-10-03T15:00"));

    expect(await getIds()).toEqual(["pending-recent", "pending-old", "approved-recent", "rejected-recent"]);
    expect(await getIds({ status: "PENDING" })).toEqual(["expired", "pending-recent", "pending-old"]);
  });

  it("по умолчанию — все PENDING (первыми) и решённые за последние 30 дней", async () => {
    expect(await getIds()).toEqual(["pending-recent", "pending-old", "approved-recent", "rejected-recent"]);
  });

  it("days меняет период для решённых заявок, PENDING остаются", async () => {
    expect(await getIds({ days: 7 })).toEqual(["pending-recent", "pending-old", "approved-recent"]);
    expect(await getIds({ days: 365 })).toContain("approved-old");
  });

  it("status оставляет заявки одного статуса в пределах периода", async () => {
    expect(await getIds({ status: "APPROVED" })).toEqual(["approved-recent"]);
    expect(await getIds({ status: "PENDING" })).toEqual(["pending-recent", "pending-old"]);
  });

  it("limit обрезает список, не теряя нерешённые заявки", async () => {
    expect(await getIds({ limit: 2 })).toEqual(["pending-recent", "pending-old"]);
  });

  it("без limit — не больше 100 записей", async () => {
    for (let i = 0; i < 120; i++) await repo.createLeaveRequest(leave(`extra-${i}`, "APPROVED", daysAgo(1)));

    expect(await getIds()).toHaveLength(100);
  });

  it.each([
    "limit=0",
    "limit=101",
    "limit=1.5",
    "limit=abc",
    "limit=",
    "limit=1&limit=2",
    "days=0",
    "days=366",
    "days=-1",
    "status=UNKNOWN",
    "status=approved",
  ])("?%s → 400 VALIDATION_ERROR", async (query) => {
    const res = await request(app).get(`${PATH}?${query}`).set(auth("STAFF"));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("RBAC проверяется до валидации: STUDENT → 403, без токена → 401", async () => {
    expect((await request(app).get(`${PATH}?limit=0`).set(auth("STUDENT"))).status).toBe(403);
    expect((await request(app).get(`${PATH}?limit=0`)).status).toBe(401);
  });

  it("отдаёт имя ученика; имя неизвестно — поля нет (BE-258)", async () => {
    jest.spyOn(repo, "getStudentNames").mockResolvedValue(new Map([["student-pending-old", "Петров Иван"]]));

    const res = await request(app).get(PATH).query({ status: "PENDING" }).set(auth("STAFF"));

    expect(res.body.data.map((item: { id: string; studentName?: string }) => [item.id, item.studentName])).toEqual([
      ["pending-recent", undefined],
      ["pending-old", "Петров Иван"],
    ]);
  });

  it("граница периода включается и считается от текущего времени", async () => {
    const now = new Date("2026-12-20T12:00:00.000Z");
    const boundaryRepo = new MockBoardingRepository();
    await boundaryRepo.createLeaveRequest(leave("on-edge", "APPROVED", new Date("2026-11-20T12:00:00.000Z")));
    await boundaryRepo.createLeaveRequest(leave("too-old", "APPROVED", new Date("2026-11-20T11:59:59.999Z")));

    const result = await new GetLeaveRequestsUseCase(boundaryRepo, () => now).execute({ days: 30, limit: 100 });

    expect(result.value.map((item) => item.id)).toEqual(["on-edge"]);
  });
});
