/**
 * BE-89: `PATCH /admin/requests/:id` — исполнителем можно назначить только
 * существующего активного сотрудника (STAFF/ADMIN/SUPERADMIN).
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const REQUEST_ID = "5a0f2c1e-9b7d-4e3a-8c6f-1d2e3f4a5b6c";
const USER_ID = "6b1f3d2e-0c8e-4f4b-9d7a-2e3f4a5b6c7d";
const PREVIOUS_ID = "7c2a4e3f-1d9f-4a5c-8e8b-3f4a5b6c7d8e";
const PG_ERROR = 'insert or update on table "requests" violates foreign key constraint "requests_assignee_id_fkey"';

const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

async function createApp(assigneeId?: string) {
  const userRepo = new MockUserRepository();
  const requestRepo = new MockRequestRepository();
  const auditRepo = new MockAuditRepository();
  const createdAt = new Date("2026-12-01T10:00:00Z");
  await requestRepo.save({
    id: REQUEST_ID,
    type: "IT",
    title: "Не работает проектор",
    description: "Кабинет 305",
    status: "PENDING",
    priority: "HIGH",
    creatorId: "user-1",
    assigneeId,
    createdAt,
    updatedAt: createdAt,
  });

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: requestRepo,
    ratingRepository: new MockRatingRepository(),
    auditRepository: auditRepo,
  }));
  app.use(errorHandlerMiddleware);

  const addUser = async (role: Role, isActive = true) => {
    const email = Email.create("assignee@primakov.school").value;
    const user = new User(USER_ID, email, Password.fromHash("x"), "Имя", "Фамилия", role, createdAt);
    user.isActive = isActive;
    await userRepo.save(user);
  };
  const patch = (body: object) => request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send(body);
  const stored = async () => (await requestRepo.getById(REQUEST_ID)).value!;
  const statusAudit = async () => (await auditRepo.getRecent({ action: "REQUEST_STATUS_CHANGED" })).value;
  return { userRepo, requestRepo, addUser, patch, stored, statusAudit };
}

type Context = Awaited<ReturnType<typeof createApp>>;

async function expectInvalidAssignee({ patch, stored, statusAudit }: Context) {
  const res = await patch({ status: "IN_PROGRESS", assigneeId: USER_ID });

  expect(res.status).toBe(400);
  expect(res.body.error.message).toBe("Invalid assignee");
  expect(await stored()).toMatchObject({ status: "PENDING", assigneeId: PREVIOUS_ID });
  expect(await statusAudit()).toHaveLength(0);
}

describe("PATCH /api/admin/requests/:id — исполнитель (BE-89)", () => {
  it.each(["STAFF", "ADMIN", "SUPERADMIN"] as const)("200: назначается активный %s", async (role) => {
    const { addUser, patch, stored } = await createApp();
    await addUser(role);

    const res = await patch({ assigneeId: USER_ID });

    expect(res.status).toBe(200);
    expect((await stored()).assigneeId).toBe(USER_ID);
  });

  it.each(["STUDENT", "TEACHER"] as const)("400 Invalid assignee: %s, заявка не меняется", async (role) => {
    const context = await createApp(PREVIOUS_ID);
    await context.addUser(role);

    await expectInvalidAssignee(context);
  });

  it("400 Invalid assignee: сотрудник заблокирован", async () => {
    const context = await createApp(PREVIOUS_ID);
    await context.addUser("STAFF", false);

    await expectInvalidAssignee(context);
  });

  it("400 Invalid assignee: сотрудник удалён", async () => {
    const context = await createApp(PREVIOUS_ID);
    await context.addUser("STAFF");
    await context.userRepo.delete(USER_ID);

    await expectInvalidAssignee(context);
  });

  it("400 Invalid assignee: пользователя нет", async () => {
    await expectInvalidAssignee(await createApp(PREVIOUS_ID));
  });

  it("200: прежний исполнитель, потерявший права, не мешает менять остальные поля", async () => {
    const { addUser, patch, stored } = await createApp(USER_ID);
    await addUser("STAFF", false);

    const res = await patch({ status: "IN_PROGRESS", assigneeId: USER_ID });

    expect(res.status).toBe(200);
    expect(await stored()).toMatchObject({ status: "IN_PROGRESS", assigneeId: USER_ID });
  });

  it("200: null снимает исполнителя", async () => {
    const { patch, stored } = await createApp(PREVIOUS_ID);

    const res = await patch({ assigneeId: null });

    expect(res.status).toBe(200);
    expect((await stored()).assigneeId).toBeNull();
  });

  it.each([
    ["чтении заявки", (c: Context) => jest.spyOn(c.requestRepo, "getById").mockResolvedValueOnce(Result.fail(PG_ERROR))],
    ["поиске исполнителя", (c: Context) => jest.spyOn(c.userRepo, "findById").mockResolvedValueOnce(Result.fail(PG_ERROR))],
    ["записи заявки", (c: Context) => jest.spyOn(c.requestRepo, "update").mockResolvedValueOnce(Result.fail(PG_ERROR))],
  ])("сбой БД при %s: 500 без деталей", async (_name, breakDb) => {
    const context = await createApp(PREVIOUS_ID);
    await context.addUser("STAFF");
    breakDb(context);

    const res = await context.patch({ assigneeId: USER_ID });

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({ code: "INTERNAL_ERROR", message: "Internal server error" });
    expect((await context.stored()).assigneeId).toBe(PREVIOUS_ID);
  });
});
