/**
 * BE-75: правила переходов статусов заявки и аудит смены статуса
 * на обоих путях: `PATCH /requests/:id/status` и `PATCH /admin/requests/:id`.
 */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { RequestStatus } from "../../src/domain/repositories/IRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const REQUEST_ID = "7b7e1c1a-0f5e-4c55-9d0e-3f1a2b3c4d5e";
const STAFF_ID = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const ADMIN_ID = "2e3d4c5b-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const STATUS_CHANGED = "REQUEST_STATUS_CHANGED";

const auth = (userId: string, role: "STAFF" | "ADMIN") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${role.toLowerCase()}@primakov.school`, role, permissions: [] })}`,
});

async function createApp(status: RequestStatus) {
  const requestRepo = new MockRequestRepository();
  const auditRepo = new MockAuditRepository();
  const createdAt = new Date("2026-01-10T10:00:00Z");
  const completedAt = status === "COMPLETED" ? new Date("2026-01-11T10:00:00Z") : undefined;
  await requestRepo.save({
    id: REQUEST_ID,
    type: "IT",
    title: "Сломан монитор",
    description: "Нет картинки",
    status,
    priority: "HIGH",
    creatorId: "user-1",
    createdAt,
    updatedAt: createdAt,
    completedAt,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(requestRepo, auditRepo));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: requestRepo,
    ratingRepository: new MockRatingRepository(),
    auditRepository: auditRepo,
  }));
  app.use(errorHandlerMiddleware);

  const stored = async () => (await requestRepo.getById(REQUEST_ID)).value!;
  const statusAudit = async () => (await auditRepo.getRecent({ action: STATUS_CHANGED })).value!;
  return { app, requestRepo, auditRepo, stored, statusAudit, completedAt };
}

type App = Awaited<ReturnType<typeof createApp>>["app"];

const ROUTES = [
  {
    name: "PATCH /requests/:id/status",
    actorId: STAFF_ID,
    patch: (app: App, body: object) =>
      request(app).patch(`/api/requests/${REQUEST_ID}/status`).set(auth(STAFF_ID, "STAFF")).send(body),
  },
  {
    name: "PATCH /admin/requests/:id",
    actorId: ADMIN_ID,
    patch: (app: App, body: object) =>
      request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(auth(ADMIN_ID, "ADMIN")).send(body),
  },
];

describe.each(ROUTES)("$name — переходы статусов (BE-75)", ({ actorId, patch }) => {
  it.each([
    ["PENDING", "IN_PROGRESS"],
    ["PENDING", "COMPLETED"],
    ["PENDING", "CANCELLED"],
    ["IN_PROGRESS", "PENDING"],
    ["IN_PROGRESS", "COMPLETED"],
    ["IN_PROGRESS", "CANCELLED"],
  ] as const)("200 и запись в аудит: %s -> %s", async (from, to) => {
    const { app, stored, statusAudit } = await createApp(from);

    const res = await patch(app, { status: to, notes: "секретная заметка" });

    expect(res.status).toBe(200);
    expect((await stored()).status).toBe(to);
    const logs = await statusAudit();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      userId: actorId,
      entity: "REQUEST",
      entityId: REQUEST_ID,
      details: { from, to },
    });
    expect(JSON.stringify(logs[0])).not.toContain("секретная заметка");
  });

  it.each([
    ["COMPLETED", "PENDING"],
    ["COMPLETED", "IN_PROGRESS"],
    ["COMPLETED", "CANCELLED"],
    ["CANCELLED", "PENDING"],
    ["CANCELLED", "IN_PROGRESS"],
    ["CANCELLED", "COMPLETED"],
  ] as const)("400, заявка не меняется: %s -> %s", async (from, to) => {
    const { app, stored, statusAudit, completedAt } = await createApp(from);

    const res = await patch(app, { status: to, notes: "переоткрыть" });

    expect(res.status).toBe(400);
    const after = await stored();
    expect(after.status).toBe(from);
    expect(after.completedAt).toEqual(completedAt);
    expect(after.notes).toBeUndefined();
    expect(await statusAudit()).toHaveLength(0);
  });

  it("тот же статус: заметка меняется, completedAt сохраняется, смены статуса в аудите нет", async () => {
    const { app, stored, statusAudit, completedAt } = await createApp("COMPLETED");

    const res = await patch(app, { status: "COMPLETED", notes: "дополнение" });

    expect(res.status).toBe(200);
    const after = await stored();
    expect(after.notes).toBe("дополнение");
    expect(after.completedAt).toEqual(completedAt);
    expect(await statusAudit()).toHaveLength(0);
  });

  it("409, если заявку закрыли после чтения: статус и заметка не меняются, аудита нет (BE-130)", async () => {
    const { app, requestRepo, stored, statusAudit, completedAt } = await createApp("COMPLETED");
    const stale = { ...(await stored()), status: "IN_PROGRESS" as const, completedAt: undefined };
    jest.spyOn(requestRepo, "getById").mockResolvedValueOnce(Result.ok(stale));

    const res = await patch(app, { status: "PENDING", notes: "устаревшая заметка" });

    expect(res.status).toBe(409);
    const after = await stored();
    expect(after).toMatchObject({ status: "COMPLETED", completedAt });
    expect(after.notes).toBeUndefined();
    expect(await statusAudit()).toHaveLength(0);
  });

  it("409 и без смены статуса: заметка по устаревшей копии не переоткрывает закрытую заявку (BE-130)", async () => {
    const { app, requestRepo, stored } = await createApp("COMPLETED");
    const stale = { ...(await stored()), status: "IN_PROGRESS" as const };
    jest.spyOn(requestRepo, "getById").mockResolvedValueOnce(Result.ok(stale));

    const res = await patch(app, { status: "IN_PROGRESS", notes: "ещё работаю" });

    expect(res.status).toBe(409);
    expect((await stored()).status).toBe("COMPLETED");
  });

  it("сбой сохранения: 500 и в аудите нет смены статуса", async () => {
    const { app, requestRepo, statusAudit } = await createApp("PENDING");
    jest.spyOn(requestRepo, "update").mockResolvedValueOnce(Result.fail("Failed to update request"));

    const res = await patch(app, { status: "IN_PROGRESS" });

    expect(res.status).toBe(500);
    expect(await statusAudit()).toHaveLength(0);
  });

  it("сбой аудита не отменяет смену статуса и попадает в лог", async () => {
    const { app, auditRepo, stored } = await createApp("PENDING");
    jest.spyOn(auditRepo, "record").mockResolvedValue(Result.fail("audit down"));
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await patch(app, { status: "IN_PROGRESS" });

    expect(res.status).toBe(200);
    expect((await stored()).status).toBe("IN_PROGRESS");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("audit"), "audit down");
    log.mockRestore();
  });
});

describe("PATCH /admin/requests/:id — поля без смены статуса (BE-75)", () => {
  it("200: приоритет закрытой заявки меняется, статус и completedAt прежние", async () => {
    const { app, stored, statusAudit, completedAt } = await createApp("COMPLETED");

    const res = await ROUTES[1].patch(app, { priority: "LOW" });

    expect(res.status).toBe(200);
    const after = await stored();
    expect(after).toMatchObject({ status: "COMPLETED", priority: "LOW" });
    expect(after.completedAt).toEqual(completedAt);
    expect(await statusAudit()).toHaveLength(0);
  });
});
