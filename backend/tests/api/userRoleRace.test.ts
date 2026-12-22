/**
 * BE-180: блокировка, удаление и сброс пароля проверяют права по роли на момент записи.
 * Учётку, параллельно повышенную до ADMIN, обычный ADMIN не изменит → 403, как при обычном отказе политики.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { ACCOUNT_MANAGEMENT_FORBIDDEN } from "../../src/application/admin/userManagementPolicy";
import { USER_NOT_FOUND, USER_ROLE_CHANGED } from "../../src/domain/repositories/IUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const USER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

/** Как Postgres: findById отдаёт снимок; сразу после первого чтения выполняется параллельная запись. */
class RacingUserRepository extends MockUserRepository {
  public concurrent?: () => Promise<unknown>;

  async findById(id: string): Promise<Result<User | null>> {
    const found = await super.findById(id);
    if (!found.value) return found;
    const snapshot = Object.assign(Object.create(User.prototype), found.value) as User;
    const concurrent = this.concurrent;
    this.concurrent = undefined;
    await concurrent?.();
    return Result.ok(snapshot);
  }
}

async function createContext() {
  const userRepo = new RacingUserRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value, Password.fromHash("old-hash"), "Имя", "Фамилия", "TEACHER", new Date())
  );
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: userRepo,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      announcementRepository: new MockAnnouncementRepository(),
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, userRepo };
}

const operations: Array<[string, (app: express.Express) => request.Test]> = [
  ["блокировка", (app) => request(app).patch(`/api/admin/users/${USER_ID}/status`).set(admin).send({ isActive: false })],
  ["удаление", (app) => request(app).delete(`/api/admin/users/${USER_ID}`).set(admin)],
  ["сброс пароля", (app) => request(app).post(`/api/admin/users/${USER_ID}/reset-password`).set(admin)],
];

describe.each(operations)("BE-180: %s при параллельной смене роли", (_name, send) => {
  it("цель повышена до ADMIN после чтения → 403, учётка не меняется", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = () => userRepo.update(USER_ID, { role: "ADMIN" });

    const res = await send(app);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe(ACCOUNT_MANAGEMENT_FORBIDDEN);
    const stored = (await userRepo.findById(USER_ID)).value!;
    expect(stored).toMatchObject({ role: "ADMIN", isActive: true, mustChangePassword: false });
    expect(stored.password.hash).toBe("old-hash");
  });

  it("роль сменилась на непривилегированную → 409, как в PUT, учётка не меняется", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = () => userRepo.update(USER_ID, { role: "STAFF" });

    const res = await send(app);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(USER_ROLE_CHANGED);
    const stored = (await userRepo.findById(USER_ID)).value!;
    expect(stored).toMatchObject({ role: "STAFF", isActive: true });
    expect(stored.password.hash).toBe("old-hash");
  });

  it("цель удалена после чтения → 404", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = () => userRepo.delete(USER_ID);

    const res = await send(app);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe(USER_NOT_FOUND);
  });

  it("роль не менялась → 200", async () => {
    const { app } = await createContext();

    expect((await send(app)).status).toBe(200);
  });
});
