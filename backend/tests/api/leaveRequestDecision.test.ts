/**
 * BE-79: решение по заявке на выезд принимается один раз, несуществующая заявка → 404,
 * решение пишется в аудит с исполнителем и без данных ученика.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { LeaveStatus, WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

const LEAVE_ID = "11111111-1111-4111-8111-111111111111";
const UNKNOWN_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const STAFF_ID = "44444444-4444-4444-8444-444444444444";
const STAFF_EMAIL = "staff@primakov.school";

const staffAuth = {
  Authorization: `Bearer ${signToken({ userId: STAFF_ID, email: STAFF_EMAIL, role: "STAFF", permissions: [] })}`,
};

async function createApp(status: LeaveStatus = "PENDING", authorId = STUDENT_ID) {
  const repo = new MockBoardingRepository();
  const auditRepo = new MockAuditRepository();
  await repo.createLeaveRequest(
    new WeekendLeaveRequest(
      LEAVE_ID,
      authorId,
      "2026-10-30T17:00:00Z",
      "2026-11-01T21:00:00Z",
      "PARENTS",
      status,
      true,
      new Date("2026-10-28T10:00:00Z")
    )
  );
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo, auditRepo));
  app.use(errorHandlerMiddleware);

  const decide = (id: string, next: string) =>
    request(app).patch(`/api/boarding/admin/leave-requests/${id}/status`).set(staffAuth).send({ status: next });
  const storedStatus = async () => (await repo.getLeaveRequests({ limit: 100 }))[0].status;
  const audit = async () => (await auditRepo.getRecent({ action: "LEAVE_REQUEST_STATUS_CHANGED" })).value;
  return { decide, storedStatus, audit, auditRepo };
}

describe("PATCH /boarding/admin/leave-requests/:id/status (BE-79)", () => {
  // До возвращения из заявки createApp: просроченную одобрить нельзя (BE-219)
  beforeEach(() => freezeTime("2026-10-29T09:00:00.000Z"));
  afterEach(() => jest.useRealTimers());

  it("просроченная заявка: одобрить нельзя — 400, отклонить можно (BE-219)", async () => {
    const { decide, storedStatus, audit } = await createApp();
    jest.setSystemTime(new Date("2026-11-01T21:00:00.000Z")); // ровно время возвращения

    const approved = await decide(LEAVE_ID, "APPROVED");

    expect(approved.status).toBe(400);
    expect(JSON.stringify(approved.body)).toContain("Leave request return date has already passed");
    expect(await storedStatus()).toBe("PENDING");
    expect(await audit()).toHaveLength(0);

    expect((await decide(LEAVE_ID, "REJECTED")).status).toBe(200);
    expect(await storedStatus()).toBe("REJECTED");
  });

  it.each(["APPROVED", "REJECTED"] as const)("PENDING → %s: 200 и запись в аудит", async (next) => {
    const { decide, storedStatus, audit } = await createApp();

    const res = await decide(LEAVE_ID, next);

    expect(res.status).toBe(200);
    expect(await storedStatus()).toBe(next);
    const records = await audit();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      userId: STAFF_ID,
      userEmail: STAFF_EMAIL,
      entity: "BOARDING",
      entityId: LEAVE_ID,
      details: { from: "PENDING", to: next },
    });
    expect(records[0].ipAddress).toBeTruthy();
  });

  it("в аудит не попадают ученик и даты выезда", async () => {
    const { decide, audit } = await createApp();

    await decide(LEAVE_ID, "APPROVED");

    const [record] = await audit();
    expect(Object.keys(record.details ?? {}).sort()).toEqual(["from", "to"]);
    expect(JSON.stringify(record)).not.toContain(STUDENT_ID);
  });

  it("несуществующая заявка → 404, аудита нет", async () => {
    const { decide, storedStatus, audit } = await createApp();

    const res = await decide(UNKNOWN_ID, "APPROVED");

    expect(res.status).toBe(404);
    expect(res.body.status).toBe("error");
    expect(await storedStatus()).toBe("PENDING");
    expect(await audit()).toHaveLength(0);
  });

  it.each([
    ["APPROVED", "REJECTED"],
    ["REJECTED", "APPROVED"],
    ["APPROVED", "APPROVED"],
    ["REJECTED", "REJECTED"],
  ] as const)("решённая заявка %s → %s: 400, статус и аудит не меняются", async (current, next) => {
    const { decide, storedStatus, audit } = await createApp(current);

    const res = await decide(LEAVE_ID, next);

    expect(res.status).toBe(400);
    expect(await storedStatus()).toBe(current);
    expect(await audit()).toHaveLength(0);
  });

  it.each([
    ["PENDING", "APPROVED"],
    ["PENDING", "REJECTED"],
    ["REJECTED", "APPROVED"],
  ] as const)("собственная заявка сотрудника %s → %s: 403, статус и аудит не меняются (BE-182)", async (current, next) => {
    const { decide, storedStatus, audit } = await createApp(current, STAFF_ID);

    const res = await decide(LEAVE_ID, next);

    expect(res.status).toBe(403);
    expect(res.body.status).toBe("error");
    expect(await storedStatus()).toBe(current);
    expect(await audit()).toHaveLength(0);
  });

  it("два одновременных решения: проходит ровно одно", async () => {
    const { decide, audit } = await createApp();

    const responses = await Promise.all([decide(LEAVE_ID, "APPROVED"), decide(LEAVE_ID, "REJECTED")]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await audit()).toHaveLength(1);
  });

  it.each([
    ["ошибку", () => Promise.resolve(Result.fail<never>("audit down"))],
    ["исключение", () => Promise.reject(new Error("audit down"))],
  ])("журнал вернул %s: решение сохранено, ответ 200", async (_name, record) => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { decide, storedStatus, auditRepo } = await createApp();
    jest.spyOn(auditRepo, "record").mockImplementation(record);

    const res = await decide(LEAVE_ID, "APPROVED");

    expect(res.status).toBe(200);
    expect(await storedStatus()).toBe("APPROVED");
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
