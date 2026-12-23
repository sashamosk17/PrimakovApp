/**
 * BE-139: PUT /users/me и PUT /admin/users/:id пишут только переданные поля — параллельная смена
 * email, класса или роли не откатывается; админское изменение по устаревшей роли → 409.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { UpdateProfileUseCase } from "../../src/application/user/UpdateProfileUseCase";
import { USER_ROLE_CHANGED, UserChanges } from "../../src/domain/repositories/IUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const USER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

/** Как Postgres: findById отдаёт снимок, а не живой объект; после чтения выполняется параллельная запись. */
class RacingUserRepository extends MockUserRepository {
  public concurrent?: UserChanges;

  private async runConcurrent(id: string): Promise<void> {
    const changes = this.concurrent;
    this.concurrent = undefined;
    if (changes) await super.update(id, changes);
  }

  async update(id: string, changes: UserChanges, expectedRole?: Role) {
    await this.runConcurrent(id);
    return super.update(id, changes, expectedRole);
  }

  async findById(id: string) {
    const found = await super.findById(id);
    if (!found.value) return found;
    const snapshot = Object.assign(Object.create(User.prototype), found.value) as User;
    await this.runConcurrent(id);
    return { ...found, isSuccess: true, isFailure: false, value: snapshot } as typeof found;
  }
}

async function createContext() {
  const userRepo = new RacingUserRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", "TEACHER", new Date())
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

describe("Частичное обновление пользователя (BE-139)", () => {
  it("профиль: параллельная смена email и класса не откатывается", async () => {
    const { userRepo } = await createContext();
    userRepo.concurrent = { email: "new@primakov.school", groupName: "11-Б" };

    const result = await new UpdateProfileUseCase(userRepo).execute({ userId: USER_ID, firstName: "Новое" });

    expect(result.isSuccess).toBe(true);
    const stored = (await userRepo.findById(USER_ID)).value!;
    expect(stored.firstName).toBe("Новое");
    expect(stored.email.value).toBe("new@primakov.school");
    expect(stored.groupName).toBe("11-Б");
  });

  it("админка: параллельная смена класса не откатывается, ответ содержит свежие данные", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = { groupName: "11-Б" };

    const res = await request(app).put(`/api/admin/users/${USER_ID}`).set(admin).send({ firstName: "Новое" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ firstName: "Новое", groupName: "11-Б" });
  });

  it("админка: форма прислала прежний статус — параллельная блокировка не снимается", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = { isActive: false };

    const res = await request(app).put(`/api/admin/users/${USER_ID}`).set(admin).send({ firstName: "Новое", isActive: true });

    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });

  it("админка: роль цели сменилась после чтения → 409, учётка не меняется", async () => {
    const { app, userRepo } = await createContext();
    userRepo.concurrent = { role: "ADMIN" };

    const res = await request(app)
      .put(`/api/admin/users/${USER_ID}`)
      .set(admin)
      .send({ firstName: "Новое", role: "STUDENT", isActive: false });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(USER_ROLE_CHANGED);
    expect((await userRepo.findById(USER_ID)).value).toMatchObject({ role: "ADMIN", firstName: "Имя", isActive: true });
  });

  it("админка: роль, статус и профиль меняются одним запросом", async () => {
    const { app, userRepo } = await createContext();

    const res = await request(app)
      .put(`/api/admin/users/${USER_ID}`)
      .set(admin)
      .send({ firstName: "Новое", role: "STAFF", isActive: false, email: "other@primakov.school" });

    expect(res.status).toBe(200);
    const stored = (await userRepo.findById(USER_ID)).value!;
    expect(stored).toMatchObject({ role: "STAFF", isActive: false, firstName: "Новое", lastName: "Фамилия" });
    expect(stored.email.value).toBe("other@primakov.school");
  });
});
