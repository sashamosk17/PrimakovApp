/**
 * BE-30: Zod-валидация `PATCH /admin/users/:id/status` и `PATCH /admin/requests/:id`.
 * `:id` — UUID, тело — строгая схема (enum статусов, лишние поля → 400).
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

const USER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const REQUEST_ID = "8e2d4b61-0c3f-4a5b-8e7d-6f5e4d3c2b1a";
const ASSIGNEE_ID = "b7a6c5d4-e3f2-4a1b-9c8d-7e6f5a4b3c2d";

async function createApp() {
  const userRepo = new MockUserRepository();
  const requestRepo = new MockRequestRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STUDENT", new Date())
  );
  await userRepo.save(
    new User(ASSIGNEE_ID, Email.create("assignee@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STAFF", new Date())
  );
  await requestRepo.save({
    id: REQUEST_ID,
    type: "IT",
    title: "Не работает проектор",
    description: "Кабинет 305",
    status: "PENDING",
    priority: "HIGH",
    creatorId: USER_ID,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
  });

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({ userRepository: userRepo, requestRepository: requestRepo, ratingRepository: new MockRatingRepository() }));
  app.use(errorHandlerMiddleware);
  return { app, userRepo, requestRepo };
}

const admin = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role: "ADMIN", permissions: ROLE_PERMISSIONS.ADMIN || [] })}`,
};

describe("PATCH /api/admin/users/:id/status — валидация (BE-30)", () => {
  it("200: валидный UUID и boolean isActive", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${USER_ID}/status`).set(admin).send({ isActive: false });

    expect(res.status).toBe(200);
    expect((await userRepo.findById(USER_ID)).value?.isActive).toBe(false);
  });

  it("400 VALIDATION_ERROR: :id не UUID", async () => {
    const { app } = await createApp();
    const res = await request(app).patch("/api/admin/users/not-a-uuid/status").set(admin).send({ isActive: false });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe("id");
  });

  it.each([
    ["isActive строкой", { isActive: "false" }],
    ["isActive числом", { isActive: 0 }],
    ["без isActive", {}],
    ["лишнее поле role", { isActive: true, role: "SUPERADMIN" }],
  ])("400 VALIDATION_ERROR: %s, статус не меняется", async (_name, body) => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${USER_ID}/status`).set(admin).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const user = (await userRepo.findById(USER_ID)).value;
    expect(user?.isActive).toBe(true);
    expect(user?.role).toBe("STUDENT");
  });
});

describe("PATCH /api/admin/requests/:id — валидация (BE-30)", () => {
  it("200: статус, заметка и исполнитель как отправляет admin-web", async () => {
    const { app, requestRepo } = await createApp();
    const res = await request(app)
      .patch(`/api/admin/requests/${REQUEST_ID}`)
      .set(admin)
      .send({ status: "IN_PROGRESS", notes: "Взял в работу", assigneeId: ASSIGNEE_ID });

    expect(res.status).toBe(200);
    const saved = (await requestRepo.getById(REQUEST_ID)).value;
    expect(saved?.status).toBe("IN_PROGRESS");
    expect(saved?.assigneeId).toBe(ASSIGNEE_ID);
    expect(saved?.notes).toBe("Взял в работу");
  });

  it("200: смена только приоритета", async () => {
    const { app, requestRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send({ priority: "URGENT" });

    expect(res.status).toBe(200);
    expect((await requestRepo.getById(REQUEST_ID)).value?.priority).toBe("URGENT");
  });

  it("400 VALIDATION_ERROR: :id не UUID", async () => {
    const { app } = await createApp();
    const res = await request(app).patch("/api/admin/requests/req-1").set(admin).send({ status: "COMPLETED" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it.each([
    ["неизвестный статус", { status: "DONE" }],
    ["статус в нижнем регистре", { status: "completed" }],
    ["неизвестный приоритет", { priority: "CRITICAL" }],
    ["assigneeId не UUID", { status: "IN_PROGRESS", assigneeId: "admin-1" }],
    ["заметка длиннее 2000", { status: "IN_PROGRESS", notes: "x".repeat(2001) }],
    ["заметка не строка", { notes: 42 }],
    ["лишнее поле creatorId", { status: "IN_PROGRESS", creatorId: ASSIGNEE_ID }],
    ["пустое тело", {}],
  ])("400 VALIDATION_ERROR: %s, заявка не меняется", async (_name, body) => {
    const { app, requestRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const saved = (await requestRepo.getById(REQUEST_ID)).value;
    expect(saved?.status).toBe("PENDING");
    expect(saved?.priority).toBe("HIGH");
    expect(saved?.creatorId).toBe(USER_ID);
  });

  it("200: assigneeId null снимает исполнителя", async () => {
    const { app, requestRepo } = await createApp();
    await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send({ assigneeId: ASSIGNEE_ID });
    const res = await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send({ assigneeId: null });

    expect(res.status).toBe(200);
    expect((await requestRepo.getById(REQUEST_ID)).value?.assigneeId).toBeNull();
  });

  it("200: notes null очищает заметку, статус меняется", async () => {
    const { app, requestRepo } = await createApp();
    await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send({ notes: "Черновик" });
    const res = await request(app).patch(`/api/admin/requests/${REQUEST_ID}`).set(admin).send({ status: "IN_PROGRESS", notes: null });

    expect(res.status).toBe(200);
    const saved = (await requestRepo.getById(REQUEST_ID)).value;
    expect(saved?.notes).toBeNull();
    expect(saved?.status).toBe("IN_PROGRESS");
  });

  it("200: заметка ровно 2000 символов", async () => {
    const { app } = await createApp();
    const res = await request(app)
      .patch(`/api/admin/requests/${REQUEST_ID}`)
      .set(admin)
      .send({ status: "IN_PROGRESS", notes: "x".repeat(2000) });

    expect(res.status).toBe(200);
  });
});

describe("Фото профиля через админку не задаётся (BE-184)", () => {
  const avatarUrl = "https://evil.example.com/a.png";
  const row = { email: "new.user@primakov.school", firstName: "Анна", lastName: "Белова", role: "STUDENT", avatarUrl };

  it("PATCH /admin/users/:id с avatarUrl → 400, фото не меняется", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${USER_ID}`).set(admin).send({ avatarUrl });

    expect(res.status).toBe(400);
    expect((await userRepo.findById(USER_ID)).value?.avatarUrl).toBeUndefined();
  });

  it.each([
    ["создание", "/api/admin/users", row],
    ["импорт", "/api/admin/users/import", { users: [row] }],
  ])("%s учётки с avatarUrl не сохраняет ссылку", async (_name, path, body) => {
    const { app, userRepo } = await createApp();
    const res = await request(app).post(path).set(admin).send(body);

    expect(res.status).toBeLessThan(300);
    const created = (await userRepo.findByEmail(row.email)).value;
    expect(created?.firstName).toBe("Анна");
    expect(created?.avatarUrl).toBeUndefined();
  });
});
