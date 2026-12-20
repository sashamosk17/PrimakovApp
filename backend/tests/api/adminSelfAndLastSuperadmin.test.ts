/**
 * BE-136: администратор не удаляет, не блокирует и не меняет роль своей учётки (403);
 * последнего активного SUPERADMIN нельзя убрать (409), в т.ч. двумя параллельными запросами.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const ROOT_A = "0b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
const ROOT_B = "1c7a3b5f-2d4e-4f6a-9b0c-1d2e3f4a5b6c";
const ADMIN_ID = "6d9f1b3c-5e7a-4b8d-9c0e-2f4a6b8c0d1e";

async function createApp(superadminIds: string[]) {
  const userRepo = new MockUserRepository();
  await userRepo.save(
    new User(ADMIN_ID, Email.create("acting.admin@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "ADMIN", new Date())
  );
  for (const id of superadminIds) {
    await userRepo.save(
      new User(id, Email.create(`${id.slice(0, 8)}@primakov.school`).value!, Password.fromHash("x"), "Корень", "Супер", "SUPERADMIN", new Date())
    );
  }
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  }));
  app.use(errorHandlerMiddleware);
  return { app, userRepo };
}

const as = (role: Role, userId: string) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});

describe("BE-136: действия над своей учёткой — 403", () => {
  it.each([
    ["удаление", (app: express.Express) => request(app).delete(`/api/admin/users/${ROOT_A}`)],
    ["блокировка через /status", (app: express.Express) => request(app).patch(`/api/admin/users/${ROOT_A}/status`).send({ isActive: false })],
    ["блокировка через PUT", (app: express.Express) => request(app).put(`/api/admin/users/${ROOT_A}`).send({ isActive: false })],
    ["смена роли", (app: express.Express) => request(app).patch(`/api/admin/users/${ROOT_A}`).send({ role: "ADMIN" })],
  ])("SUPERADMIN: %s своей учётки → 403, учётка не изменилась", async (_name, send) => {
    const { app, userRepo } = await createApp([ROOT_A, ROOT_B]);

    const res = await send(app).set(as("SUPERADMIN", ROOT_A));

    expect(res.status).toBe(403);
    expect((await userRepo.findById(ROOT_A)).value).toMatchObject({ role: "SUPERADMIN", isActive: true });
  });

  it("ADMIN: блокировка себя через PUT и удаление себя → 403", async () => {
    const { app, userRepo } = await createApp([]);

    const block = await request(app).put(`/api/admin/users/${ADMIN_ID}`).set(as("ADMIN", ADMIN_ID)).send({ isActive: false });
    const remove = await request(app).delete(`/api/admin/users/${ADMIN_ID}`).set(as("ADMIN", ADMIN_ID));

    expect(block.status).toBe(403);
    expect(remove.status).toBe(403);
    expect((await userRepo.findById(ADMIN_ID)).value?.isActive).toBe(true);
  });

  it("ADMIN по-прежнему меняет своё имя", async () => {
    const { app } = await createApp([]);

    const res = await request(app).patch(`/api/admin/users/${ADMIN_ID}`).set(as("ADMIN", ADMIN_ID)).send({ firstName: "Новое", isActive: true });

    expect(res.status).toBe(200);
  });
});

describe("BE-136: последний активный SUPERADMIN — 409", () => {
  // Действующий SUPERADMIN (токен) уже не в базе: так выглядит запрос после параллельного удаления.
  const STALE_ACTOR = "2d8b4c6a-3e5f-4a7b-8c1d-2e3f4a5b6c7d";

  it.each([
    ["удаление", (app: express.Express) => request(app).delete(`/api/admin/users/${ROOT_A}`)],
    ["блокировка", (app: express.Express) => request(app).patch(`/api/admin/users/${ROOT_A}/status`).send({ isActive: false })],
    ["понижение до ADMIN", (app: express.Express) => request(app).patch(`/api/admin/users/${ROOT_A}`).send({ role: "ADMIN" })],
  ])("%s последнего → 409, учётка не изменилась", async (_name, send) => {
    const { app, userRepo } = await createApp([ROOT_A]);

    const res = await send(app).set(as("SUPERADMIN", STALE_ACTOR));

    expect(res.status).toBe(409);
    expect((await userRepo.findById(ROOT_A)).value).toMatchObject({ role: "SUPERADMIN", isActive: true });
  });

  it("при двух SUPERADMIN один удаляет другого", async () => {
    const { app, userRepo } = await createApp([ROOT_A, ROOT_B]);

    const res = await request(app).delete(`/api/admin/users/${ROOT_B}`).set(as("SUPERADMIN", ROOT_A));

    expect(res.status).toBe(200);
    expect((await userRepo.findById(ROOT_B)).value).toBeNull();
  });

  it("двое удаляют друг друга одновременно: один 200, другой 409, SUPERADMIN остаётся", async () => {
    const { app, userRepo } = await createApp([ROOT_A, ROOT_B]);

    const [first, second] = await Promise.all([
      request(app).delete(`/api/admin/users/${ROOT_B}`).set(as("SUPERADMIN", ROOT_A)),
      request(app).delete(`/api/admin/users/${ROOT_A}`).set(as("SUPERADMIN", ROOT_B)),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect((await userRepo.findByRole("SUPERADMIN")).value).toHaveLength(1);
  });
});
