/**
 * BE-185: телефон и telegram, заданные администратором, попадают в ссылки `tel:` и `t.me/`,
 * поэтому формат тот же, что в профиле (`PUT /users/me`).
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { signToken } from "../../src/shared/utils/jwt";

const USER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const PHONE = "+7 (999) 777-66-55";
const TELEGRAM = "@ivan.petrov";
const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

async function createApp() {
  const userRepo = new MockUserRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STUDENT", new Date())
  );
  await userRepo.update(USER_ID, { phone: PHONE, telegram: TELEGRAM });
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
  const contacts = async () => {
    const user = (await userRepo.findById(USER_ID)).value!;
    return { phone: user.phone, telegram: user.telegram };
  };
  return { app, contacts };
}

describe.each(["put", "patch"] as const)("%s /admin/users/:id: формат контактов (BE-185)", (method) => {
  it.each([
    { phone: "*#06#" },
    { phone: "123" },
    { phone: "+7 999 777-66-55;ext=1" },
    { telegram: "joinchat/AAAA" },
    { telegram: "https://t.me/ivan" },
    { telegram: "ivan?start=1" },
  ])("%j → 400, контакты не меняются", async (body) => {
    const { app, contacts } = await createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_ID}`).set(admin).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await contacts()).toEqual({ phone: PHONE, telegram: TELEGRAM });
  });

  it("допустимые контакты сохраняются без пробелов по краям", async () => {
    const { app, contacts } = await createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_ID}`).set(admin).send({
      phone: " 8 495 123-45-67 ",
      telegram: " new_nick ",
    });

    expect(res.status).toBe(200);
    expect(await contacts()).toEqual({ phone: "8 495 123-45-67", telegram: "new_nick" });
  });

  it.each([null, "", "  "])("%j очищает контакты", async (empty) => {
    const { app, contacts } = await createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_ID}`).set(admin).send({ phone: empty, telegram: empty });

    expect(res.status).toBe(200);
    const saved = await contacts();
    expect(saved.phone ?? null).toBeNull();
    expect(saved.telegram ?? null).toBeNull();
  });
});
