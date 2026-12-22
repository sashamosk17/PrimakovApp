import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/mock/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

function createApp() {
  const repo = new MockStoryRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

describe("GET /api/stories", () => {
  it("200 и массив активных сторис", async () => {
    const { app } = createApp();
    const token = signToken({ userId: "user-1", email: "student@test.ru", role: "STUDENT", permissions: [] });
    const res = await request(app).get("/api/stories").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty("title");
  });
});

describe("POST /api/stories/:storyId/view", () => {
  it("200 при отметке сторис как просмотренной", async () => {
    const { app } = createApp();
    const token = signToken({
      userId: "user-1",
      email: "ivan.petrov@primakov.school",
      role: "STUDENT",
      permissions: [],
    });

    const res = await request(app)
      .post("/api/stories/5a000000-0000-4000-8000-000000000003/view")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });
});

describe("Admin Story Management (POST, PUT, DELETE)", () => {
  const adminToken = signToken({
    userId: "admin-1",
    email: "admin@primakov.school",
    role: "ADMIN",
    permissions: [],
  });

  const studentToken = signToken({
    userId: "student-1",
    email: "student@primakov.school",
    role: "STUDENT",
    permissions: [],
  });

  it("admin can create story with link and description", async () => {
    const { app } = createApp();
    const res = await request(app)
      .post("/api/stories")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "Гимназический бал",
        description: "Дресс-код: black tie. Начало в 18:00.",
        imageUrl: "https://primakov.school/ball.jpg",
        linkUrl: "https://primakov.school/events/ball",
        linkText: "Купить билет",
        expiresInDays: 7,
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("success");
    expect(res.body.data.title).toBe("Гимназический бал");
    expect(res.body.data.linkText).toBe("Купить билет");
  });

  it("student cannot create story (403)", async () => {
    const { app } = createApp();
    const res = await request(app)
      .post("/api/stories")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        title: "Хакерская история",
        description: "Тест",
      });

    expect(res.status).toBe(403);
  });

  it("admin can update story", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/stories/5a000000-0000-4000-8000-000000000001")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "Обновленный День открытых дверей",
        linkText: "Новая ссылка",
      });

    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe("Обновленный День открытых дверей");
  });

  it("admin can delete story", async () => {
    const { app } = createApp();
    const res = await request(app)
      .delete("/api/stories/5a000000-0000-4000-8000-000000000001")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });
});

describe("Story management: матрица ролей", () => {
  const tokenFor = (role: Role) =>
    signToken({ userId: `${role.toLowerCase()}-1`, email: `${role.toLowerCase()}@primakov.school`, role, permissions: [] });

  const mutations = [
    { name: "POST /", send: (app: express.Express) => request(app).post("/api/stories").send({ title: "T", description: "D" }) },
    { name: "PUT /:id", send: (app: express.Express) => request(app).put("/api/stories/5a000000-0000-4000-8000-000000000001").send({ title: "Изменено" }) },
    { name: "DELETE /:id", send: (app: express.Express) => request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000001") },
  ];

  it.each(mutations)("$name без токена → 401, сторис не меняются", async ({ send }) => {
    const { app, repo } = createApp();
    const before = (await repo.getAll()).value;

    const res = await send(app);

    expect(res.status).toBe(401);
    expect((await repo.getAll()).value).toEqual(before);
  });

  it.each(mutations)("$name от STUDENT → 403, сторис не меняются", async ({ send }) => {
    const { app, repo } = createApp();
    const before = (await repo.getAll()).value;

    const res = await send(app).set("Authorization", `Bearer ${tokenFor("STUDENT")}`);

    expect(res.status).toBe(403);
    expect((await repo.getAll()).value).toEqual(before);
  });

  it.each<Role>(["ADMIN", "SUPERADMIN"])("%s может создать, изменить и удалить сторис", async (role) => {
    const { app } = createApp();
    const auth = `Bearer ${tokenFor(role)}`;

    const created = await request(app).post("/api/stories").set("Authorization", auth).send({ title: "T", description: "D" });
    const updated = await request(app).put("/api/stories/5a000000-0000-4000-8000-000000000001").set("Authorization", auth).send({ title: "Изменено" });
    const deleted = await request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000001").set("Authorization", auth);

    expect(created.status).toBe(201);
    expect(updated.status).toBe(200);
    expect(deleted.status).toBe(200);
  });
});


describe("Story management: TEACHER — только свои сторис (BE-135)", () => {
  const teacher1 = signToken({ userId: "teacher-1", email: "teacher1@primakov.school", role: "TEACHER", permissions: [] });
  const snapshot = async (repo: MockStoryRepository, id: string) =>
    JSON.parse(JSON.stringify((await repo.getById(id)).value));

  it("PUT чужой сторис (автор — администрация) → 403, сторис не изменилась", async () => {
    const { app, repo } = createApp();
    const before = await snapshot(repo, "5a000000-0000-4000-8000-000000000001");

    const res = await request(app)
      .put("/api/stories/5a000000-0000-4000-8000-000000000001")
      .set("Authorization", `Bearer ${teacher1}`)
      .send({ title: "Подмена", linkUrl: "https://evil.example" });

    expect(res.status).toBe(403);
    expect(await snapshot(repo, "5a000000-0000-4000-8000-000000000001")).toEqual(before);
  });

  it("PUT сторис другого учителя → 403, сторис не изменилась", async () => {
    const { app, repo } = createApp();
    const before = await snapshot(repo, "5a000000-0000-4000-8000-000000000003");

    const res = await request(app).put("/api/stories/5a000000-0000-4000-8000-000000000003").set("Authorization", `Bearer ${teacher1}`).send({ title: "X" });

    expect(res.status).toBe(403);
    expect(await snapshot(repo, "5a000000-0000-4000-8000-000000000003")).toEqual(before);
  });

  it("DELETE чужой сторис → 403, сторис осталась", async () => {
    const { app, repo } = createApp();

    const res = await request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000001").set("Authorization", `Bearer ${teacher1}`);

    expect(res.status).toBe(403);
    expect((await repo.getById("5a000000-0000-4000-8000-000000000001")).value).not.toBeNull();
  });

  it("PUT и DELETE своей сторис → 200", async () => {
    const { app, repo } = createApp();
    const auth = `Bearer ${teacher1}`;

    const updated = await request(app).put("/api/stories/5a000000-0000-4000-8000-000000000002").set("Authorization", auth).send({ title: "Моя, изменено" });
    expect(updated.status).toBe(200);
    expect((await repo.getById("5a000000-0000-4000-8000-000000000002")).value?.title).toBe("Моя, изменено");

    const deleted = await request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000002").set("Authorization", auth);
    expect(deleted.status).toBe(200);
    expect((await repo.getById("5a000000-0000-4000-8000-000000000002")).value).toBeNull();
  });

  it("автор созданной сторис — владелец токена, author в теле отклоняется (BE-98, BE-159)", async () => {
    const { app, repo } = createApp();

    const send = (body: object) =>
      request(app).post("/api/stories").set("Authorization", `Bearer ${teacher1}`).send(body);

    const forged = await send({ title: "T", description: "D", author: "forged-author" });
    const created = await send({ title: "T", description: "D" });

    expect(forged.status).toBe(400);
    expect(created.status).toBe(201);
    expect(created.body.data.author).toBe("teacher-1");
    expect((await repo.getById(created.body.data.id)).value?.author).toBe("teacher-1");
  });

  it("созданную собой сторис можно изменить и удалить", async () => {
    const { app } = createApp();
    const auth = `Bearer ${teacher1}`;

    const created = await request(app).post("/api/stories").set("Authorization", auth).send({ title: "T", description: "D" });
    const id = created.body.data.id;
    const updated = await request(app).put(`/api/stories/${id}`).set("Authorization", auth).send({ title: "Изменено" });
    const deleted = await request(app).delete(`/api/stories/${id}`).set("Authorization", auth);

    expect(created.status).toBe(201);
    expect(updated.status).toBe(200);
    expect(deleted.status).toBe(200);
  });

  it.each<Role>(["ADMIN", "SUPERADMIN"])("%s меняет и удаляет сторис учителя → 200", async (role) => {
    const { app } = createApp();
    const auth = `Bearer ${signToken({ userId: `${role}-x`, email: "a@primakov.school", role, permissions: [] })}`;

    const updated = await request(app).put("/api/stories/5a000000-0000-4000-8000-000000000002").set("Authorization", auth).send({ title: "Админ" });
    const deleted = await request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000002").set("Authorization", auth);

    expect(updated.status).toBe(200);
    expect(deleted.status).toBe(200);
  });

  it("несуществующая сторис → 404 для PUT и DELETE", async () => {
    const { app } = createApp();
    const auth = `Bearer ${teacher1}`;

    const put = await request(app).put("/api/stories/5a000000-0000-4000-8000-000000000000").set("Authorization", auth).send({ title: "X" });
    const del = await request(app).delete("/api/stories/5a000000-0000-4000-8000-000000000000").set("Authorization", auth);

    expect(put.status).toBe(404);
    expect(del.status).toBe(404);
  });
});
