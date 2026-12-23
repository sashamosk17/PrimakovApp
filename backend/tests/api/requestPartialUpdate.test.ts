/**
 * BE-200: изменение заявки пишет только изменённые поля — параллельная правка
 * другого поля (назначение, приоритет, заметка) не откатывается по устаревшей копии.
 */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { Request } from "../../src/domain/repositories/IRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const REQUEST_ID = "8c8f2d2b-1a6f-4d66-8e1f-4a2b3c4d5e6f";
const FORMER_ID = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const NEW_ID = "3f4e5d6c-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const OTHER_ID = "4a5b6c7d-8e9f-4a0b-9c1d-3b4c5d6e7f8a";

const auth = (userId: string, role: "STAFF" | "ADMIN") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${role.toLowerCase()}@primakov.school`, role, permissions: [] })}`,
});

/** Заявка с исполнителем FORMER_ID; `changeAfterRead` имитирует чужую правку между чтением и записью. */
async function createApp(changeAfterRead: Partial<Request>) {
  const requestRepo = new MockRequestRepository();
  const createdAt = new Date("2026-01-10T10:00:00Z");
  await requestRepo.save({
    id: REQUEST_ID,
    type: "IT",
    title: "Сломан монитор",
    description: "Нет картинки",
    status: "IN_PROGRESS",
    priority: "HIGH",
    creatorId: "user-1",
    assigneeId: FORMER_ID,
    notes: "исходная",
    createdAt,
    updatedAt: createdAt,
  });
  const stored = async () => (await requestRepo.getById(REQUEST_ID)).value!;
  const stale = { ...(await stored()) };
  Object.assign(await stored(), changeAfterRead);
  jest.spyOn(requestRepo, "getById").mockResolvedValueOnce(Result.ok(stale));

  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(requestRepo));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: requestRepo,
    ratingRepository: new MockRatingRepository(),
    auditRepository: new MockAuditRepository(),
  }));
  app.use(errorHandlerMiddleware);

  const adminPatch = (body: object) =>
    request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(auth("admin-1", "ADMIN")).send(body);
  const statusPatch = (userId: string, body: object, role: "STAFF" | "ADMIN" = "STAFF") =>
    request(app).patch(`/api/requests/${REQUEST_ID}/status`).set(auth(userId, role)).send(body);
  return { stored, adminPatch, statusPatch };
}

describe("BE-200: параллельная правка заявки не откатывается", () => {
  it("смена приоритета по старой копии сохраняет новое назначение и отдаёт строку из БД", async () => {
    const { stored, adminPatch } = await createApp({ assigneeId: NEW_ID });

    const res = await adminPatch({ priority: "LOW" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ priority: "LOW", assigneeId: NEW_ID });
    expect(await stored()).toMatchObject({ priority: "LOW", assigneeId: NEW_ID });
  });

  it("повторно присланные прежние значения не откатывают чужие изменения", async () => {
    const { stored, adminPatch } = await createApp({ assigneeId: NEW_ID, priority: "URGENT", notes: "новая" });

    const res = await adminPatch({ status: "IN_PROGRESS", assigneeId: FORMER_ID, priority: "HIGH", notes: "исходная" });

    expect(res.status).toBe(200);
    expect(await stored()).toMatchObject({ assigneeId: NEW_ID, priority: "URGENT", notes: "новая" });
  });

  it("смена статуса не откатывает приоритет и заметку", async () => {
    const { stored, statusPatch } = await createApp({ priority: "URGENT", notes: "новая" });

    const res = await statusPatch(OTHER_ID, { status: "COMPLETED" });

    expect(res.status).toBe(200);
    expect(await stored()).toMatchObject({ status: "COMPLETED", priority: "URGENT", notes: "новая" });
    expect((await stored()).completedAt).toBeInstanceOf(Date);
  });

  it("409: прежний исполнитель не пишет заметку после переназначения", async () => {
    const { stored, statusPatch } = await createApp({ assigneeId: NEW_ID });

    const res = await statusPatch(FORMER_ID, { status: "IN_PROGRESS", notes: "ещё моя" });

    expect(res.status).toBe(409);
    expect(await stored()).toMatchObject({ assigneeId: NEW_ID, notes: "исходная" });
  });

  it("200: администратора, бывшего исполнителем, переназначение не блокирует", async () => {
    const { stored, statusPatch } = await createApp({ assigneeId: NEW_ID });

    const res = await statusPatch(FORMER_ID, { status: "IN_PROGRESS", notes: "от админа" }, "ADMIN");

    expect(res.status).toBe(200);
    expect(await stored()).toMatchObject({ assigneeId: NEW_ID, notes: "от админа" });
  });

  it("200: assigneeId null снимает и переназначенного после чтения исполнителя", async () => {
    const { stored, adminPatch } = await createApp({ assigneeId: NEW_ID });

    const res = await adminPatch({ assigneeId: null });

    expect(res.status).toBe(200);
    expect(res.body.data.assigneeId).toBeNull();
    expect((await stored()).assigneeId).toBeNull();
  });
});
