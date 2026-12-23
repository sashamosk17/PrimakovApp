/**
 * BE-93: изменение учётки и объявления не принимает лишних полей и пустого тела —
 * раньше они молча отбрасывались, и админ получал 200 без изменений.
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
const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

async function createApp() {
  const userRepo = new MockUserRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STUDENT", new Date())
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

async function createAnnouncement(app: express.Express): Promise<string> {
  const res = await request(app)
    .post("/api/admin/announcements")
    .set(admin)
    .send({ title: "Собрание", category: "IMPORTANT", content: "В пятницу" });
  expect(res.status).toBe(201);
  return res.body.data.id;
}

describe("Изменение учётки: строгая схема (BE-93)", () => {
  it.each(["put", "patch"] as const)("%s: лишнее поле → 400, учётка не меняется", async (method) => {
    const { app, userRepo } = await createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_ID}`).set(admin).send({ firstName: "Новое", passwordHash: "x" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect((await userRepo.findById(USER_ID)).value!.firstName).toBe("Имя");
  });

  it.each(["put", "patch"] as const)("%s: пустое тело → 400", async (method) => {
    const { app } = await createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_ID}`).set(admin).send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("тело формы admin-web (EditUserModal) принимается целиком", async () => {
    const { app } = await createApp();

    const res = await request(app).patch(`/api/admin/users/${USER_ID}`).set(admin).send({
      firstName: "Новое",
      lastName: "Фамилия",
      email: "target@primakov.school",
      role: "STUDENT",
      groupName: "10А",
      isActive: true,
      birthDate: null,
      phone: null,
      telegram: null,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.firstName).toBe("Новое");
  });
});

describe("Изменение объявления: строгая схема (BE-93)", () => {
  it.each([
    ["лишнее поле", { title: "Новое", authorId: "forged" }],
    ["пустое тело", {}],
  ])("%s → 400", async (_name, body) => {
    const { app } = await createApp();
    const id = await createAnnouncement(app);

    const res = await request(app).put(`/api/admin/announcements/${id}`).set(admin).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("тело формы admin-web (AnnouncementsView) принимается", async () => {
    const { app } = await createApp();
    const id = await createAnnouncement(app);

    const res = await request(app)
      .put(`/api/admin/announcements/${id}`)
      .set(admin)
      .send({ title: "Новое", category: "IMPORTANT", content: "В субботу" });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe("Новое");
  });
});
