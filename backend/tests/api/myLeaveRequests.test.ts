/** BE-306: `GET /boarding/my-leave-requests` — ученик видит свои заявки на выезд и только их. */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { LeaveStatus, WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { freezeTime } from "../helpers/freezeTime";

const PATH = "/api/boarding/my-leave-requests";
const ME = "44444444-4444-4444-8444-444444444444";
const OTHER = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-10-03T12:00:00.000Z");

const auth = (role: Role = "STUDENT", userId = ME) => ({
  Authorization: `Bearer ${signToken({ userId, email: "user@primakov.school", role, permissions: [] })}`,
});

/** Выезд в день `day` ноября: заявки одного ученика не пересекаются. */
const leave = (id: string, day: number, status: LeaveStatus = "PENDING", studentId = ME) => {
  const date = `2026-11-${String(day).padStart(2, "0")}`;
  const createdAt = new Date(NOW.getTime() - (30 - day) * 60_000);
  return new WeekendLeaveRequest(id, studentId, `${date}T10:00`, `${date}T20:00`, "PARENTS", status, true, createdAt);
};

describe("GET /boarding/my-leave-requests (BE-306)", () => {
  let repo: MockBoardingRepository;
  let app: express.Express;

  const get = (query: Record<string, string | number> = {}, headers = auth()) =>
    request(app).get(PATH).query(query).set(headers);

  beforeEach(() => {
    freezeTime(NOW.toISOString());
    repo = new MockBoardingRepository();
    app = express();
    app.use(express.json());
    app.use("/api/boarding", boardingRoutes(repo));
    app.use(errorHandlerMiddleware);
  });

  it("новые сверху независимо от статуса, без чужих заявок", async () => {
    await repo.createLeaveRequest(leave("pending-old", 1));
    await repo.createLeaveRequest(leave("rejected", 2, "REJECTED"));
    await repo.createLeaveRequest(leave("approved-new", 3, "APPROVED"));
    await repo.createLeaveRequest(leave("foreign", 4, "PENDING", OTHER));

    const res = await get();

    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { id: string; status: string }) => [r.id, r.status])).toEqual([
      ["approved-new", "APPROVED"],
      ["rejected", "REJECTED"],
      ["pending-old", "PENDING"],
    ]);
  });

  it("отдаёт только поля для показа ученику", async () => {
    await repo.createLeaveRequest(leave("one", 1));
    const res = await get();
    expect(res.body.data).toEqual([
      {
        id: "one",
        departureDate: "2026-11-01T10:00",
        returnDate: "2026-11-01T20:00",
        transportType: "PARENTS",
        status: "PENDING",
        createdAt: "2026-10-03T11:31:00.000Z",
      },
    ]);
  });

  it("закрытая системой заявка — EXPIRED и после отправки уведомления; отклонённая сотрудником — REJECTED", async () => {
    await repo.createLeaveRequest(leave("late", 1));
    await repo.createLeaveRequest(leave("refused", 9));
    await repo.updateLeaveRequestStatus("refused", "REJECTED", OTHER, NOW);
    await repo.closeEndedPendingLeaves(new Date("2026-11-05T00:00:00Z"), 10);
    await repo.markDecisionsNotified(["late", "refused"]);

    const res = await get();

    expect(res.body.data.map((r: { status: string }) => r.status)).toEqual(["REJECTED", "EXPIRED"]);
  });

  it("срок прошёл, а воркер ещё не закрыл заявку — уже EXPIRED", async () => {
    await repo.createLeaveRequest(leave("late", 1));
    freezeTime("2026-11-02T00:00:00.000Z");
    expect((await get()).body.data[0].status).toBe("EXPIRED");
  });

  it("только что поданная заявка видна в списке", async () => {
    const body = { departureDate: "2026-10-09T17:30", returnDate: "2026-10-11T21:00", transportType: "SHUTTLE" };
    const created = await request(app).post("/api/boarding/leave-request").set(auth()).send(body);
    expect((await get()).body.data[0]).toMatchObject({ id: created.body.data.id, status: "PENDING", ...body });
  });

  it("limit: по умолчанию 20, больше 50 нельзя", async () => {
    for (let day = 1; day <= 25; day++) await repo.createLeaveRequest(leave(`l${day}`, day, "APPROVED"));
    expect((await get()).body.data).toHaveLength(20);
    expect((await get({ limit: 2 })).body.data.map((r: { id: string }) => r.id)).toEqual(["l25", "l24"]);
    for (const limit of [0, 51, "все"]) expect((await get({ limit })).status).toBe(400);
  });

  it.each(["studentId", "userId"])("чужой id в параметре %s — 400, а не чужие заявки", async (name) => {
    await repo.createLeaveRequest(leave("foreign", 4, "PENDING", OTHER));
    const res = await get({ [name]: OTHER });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain("foreign");
  });

  it("без токена — 401, не ученику — 403", async () => {
    expect((await request(app).get(PATH)).status).toBe(401);
    for (const role of ["TEACHER", "STAFF", "ADMIN", "SUPERADMIN"] as Role[]) {
      expect((await get({}, auth(role))).status).toBe(403);
    }
  });

  it("сбой БД — 500 без текста ошибки", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(repo, "getStudentLeaveRequests").mockRejectedValue(new Error("pg: relation missing"));
    const res = await get();
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("relation");
  });
});
