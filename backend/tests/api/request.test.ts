/**
 * API тесты для /api/requests (хелпдеск кампуса).
 * Тестовые данные MockRequestRepository:
 *   req-1 — создатель user-1, без исполнителя, PENDING
 *   req-2 — создатель user-2, исполнитель user-1, IN_PROGRESS
 *   req-3 — создатель user-1, исполнитель user-2, COMPLETED
 */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockRequestRepository } from "../../src/infrastructure/database/mock/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { REQ_1, REQ_2, withUuidIds } from "../helpers/uuidIds";

type TestRole = "STUDENT" | "TEACHER" | "STAFF" | "ADMIN" | "SUPERADMIN";

function createApp() {
  const repo = withUuidIds(new MockRequestRepository(), "requests");
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

const auth = (userId = "user-1", role: TestRole = "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});

describe("POST /api/requests", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/requests").send({ type: "IT", title: "Сломан монитор" });
    expect(res.status).toBe(401);
  });

  it("201 при успешном создании заявки; создатель — из токена", async () => {
    const { app } = createApp();
    const res = await request(app)
      .post("/api/requests")
      .set(auth("user-1"))
      .send({ type: "IT", title: "Сломан монитор", description: "Нет картинки", priority: "HIGH", roomId: "301" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("success");
    expect(res.body.data.message).toBe("Request created successfully");
    expect(res.body.data.creatorId).toBe("user-1");
    expect(res.body.data.status).toBe("PENDING");
    expect(res.body.data.priority).toBe("HIGH");
    expect(res.body.data.roomId).toBe("301");
  });

  it("mass assignment: id, status, assigneeId и creatorId из тела игнорируются", async () => {
    const { app, repo } = createApp();
    const res = await request(app)
      .post("/api/requests")
      .set(auth("user-1"))
      .send({
        type: "IT",
        title: "Подмена полей",
        id: REQ_1,
        status: "COMPLETED",
        assigneeId: "user-9",
        creatorId: "user-9",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.id).not.toBe(REQ_1);
    expect(res.body.data.status).toBe("PENDING");
    expect(res.body.data.assigneeId).toBeUndefined();
    expect(res.body.data.creatorId).toBe("user-1");
    // существующая заявка не перезаписана
    expect((await repo.getById(REQ_1)).value?.title).not.toBe("Подмена полей");
  });

  it.each([
    [{ title: "Без типа" }],
    [{ type: "HACK", title: "Неизвестный тип" }],
    [{ type: "IT", title: "" }],
    [{ type: "IT", title: "Приоритет", priority: "ULTRA" }],
  ])("400 при невалидном теле %j", async (body) => {
    const { app } = createApp();
    const res = await request(app).post("/api/requests").set(auth("user-1")).send(body);
    expect(res.status).toBe(400);
  });
});

describe("BE-271: категория OTHER", () => {
  it("создаётся и находится по типу", async () => {
    const { app } = createApp();
    const created = await request(app).post("/api/requests").set(auth()).send({ type: "OTHER", title: "Потерян пропуск" });
    const listed = await request(app).get("/api/requests/type/other").set(auth("admin-1", "ADMIN"));

    expect(created.status).toBe(201);
    expect(created.body.data.type).toBe("OTHER");
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((r: { title: string }) => r.title)).toEqual(["Потерян пропуск"]);
  });
});

describe("GET /api/requests", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests");
    expect(res.status).toBe(401);
  });

  it("200 и только заявки текущего пользователя", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests").set(auth("user-1"));

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    res.body.data.forEach((r: { creatorId: string; assigneeId: string; status: string; type: string }) => expect(r.creatorId).toBe("user-1"));
  });
});

describe("GET /api/requests/assigned", () => {
  it.each(["STAFF", "ADMIN", "SUPERADMIN"] as const)("200 и только заявки, назначенные на пользователя (%s)", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/assigned").set(auth("user-1", role));

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    res.body.data.forEach((r: { creatorId: string; assigneeId: string; status: string; type: string }) => expect(r.assigneeId).toBe("user-1"));
  });

  it.each(["STUDENT", "TEACHER"] as const)("403 для роли %s, даже если заявки назначены на него (BE-187)", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/assigned").set(auth("user-1", role));

    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();
  });
});

describe("GET /api/requests/active", () => {
  it.each(["STUDENT", "TEACHER"] as const)("403 для роли %s (чужие заявки)", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/active").set(auth("user-1", role));
    expect(res.status).toBe(403);
  });

  it.each(["STAFF", "ADMIN", "SUPERADMIN"] as const)("200 и только активные заявки для %s", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/active").set(auth("admin-1", role));

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    res.body.data.forEach((r: { creatorId: string; assigneeId: string; status: string; type: string }) => expect(["COMPLETED", "CANCELLED"]).not.toContain(r.status));
  });
});

describe("GET /api/requests/type/:type", () => {
  it("403 для студента", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/type/IT").set(auth("user-1"));
    expect(res.status).toBe(403);
  });

  it.each(["STAFF", "ADMIN"] as const)("200 и фильтрация по типу IT для %s", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/type/IT").set(auth("admin-1", role));

    expect(res.status).toBe(200);
    res.body.data.forEach((r: { creatorId: string; assigneeId: string; status: string; type: string }) => expect(r.type).toBe("IT"));
  });

  it("400 при передаче невалидного типа заявки", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/requests/type/UNKNOWN_TYPE").set(auth("admin-1", "ADMIN"));

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Invalid request type");
  });
});

describe("PATCH /api/requests/:id/status", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).patch(`/api/requests/${REQ_1}/status`).send({ status: "COMPLETED" });
    expect(res.status).toBe(401);
  });

  it("администратор меняет статус; остальные поля заявки сохраняются", async () => {
    const { app, repo } = createApp();
    const before = (await repo.getById(REQ_1)).value!;

    const res = await request(app)
      .patch(`/api/requests/${REQ_1}/status`)
      .set(auth("admin-1", "ADMIN"))
      .send({ status: "COMPLETED", notes: "Заменили кабель" });

    expect(res.status).toBe(200);
    const after = (await repo.getById(REQ_1)).value!;
    expect(after.status).toBe("COMPLETED");
    expect(after.notes).toBe("Заменили кабель");
    expect(after.title).toBe(before.title);
    expect(after.type).toBe(before.type);
    expect(after.creatorId).toBe(before.creatorId);
    expect(after.completedAt).toBeInstanceOf(Date);
  });

  it("STAFF меняет статус заявки, на которую не назначен", async () => {
    const { app, repo } = createApp();
    const res = await request(app)
      .patch(`/api/requests/${REQ_1}/status`)
      .set(auth("staff-1", "STAFF"))
      .send({ status: "IN_PROGRESS", notes: "Взял в работу" });

    expect(res.status).toBe(200);
    const after = (await repo.getById(REQ_1)).value!;
    expect(after.status).toBe("IN_PROGRESS");
    expect(after.notes).toBe("Взял в работу");
  });

  it("STAFF: кроме status и notes поля из тела не меняются", async () => {
    const { app, repo } = createApp();
    const before = (await repo.getById(REQ_1)).value!;

    const res = await request(app)
      .patch(`/api/requests/${REQ_1}/status`)
      .set(auth("staff-1", "STAFF"))
      .send({ status: "COMPLETED", assigneeId: "staff-1", creatorId: "staff-1", priority: "URGENT" });

    expect(res.status).toBe(200);
    const after = (await repo.getById(REQ_1)).value!;
    expect(after.assigneeId).toBe(before.assigneeId);
    expect(after.creatorId).toBe(before.creatorId);
    expect(after.priority).toBe(before.priority);
  });

  it.each(["STAFF", "ADMIN", "SUPERADMIN"] as const)("назначенный исполнитель (%s) меняет статус своей заявки", async (role) => {
    const { app, repo } = createApp();
    const res = await request(app)
      .patch(`/api/requests/${REQ_2}/status`)
      .set(auth("user-1", role))
      .send({ status: "COMPLETED" });

    expect(res.status).toBe(200);
    expect((await repo.getById(REQ_2)).value?.status).toBe("COMPLETED");
  });

  it.each(["STUDENT", "TEACHER"] as const)(
    "403: назначенный исполнитель с ролью %s не меняет ни статус, ни заметки (BE-187)",
    async (role) => {
      const { app, repo } = createApp();
      const before = { ...(await repo.getById(REQ_2)).value! };

      const res = await request(app)
        .patch(`/api/requests/${REQ_2}/status`)
        .set(auth("user-1", role))
        .send({ status: "COMPLETED", notes: "после перевода" });

      expect(res.status).toBe(403);
      const after = (await repo.getById(REQ_2)).value!;
      expect(after.status).toBe(before.status);
      expect(after.notes).toBe(before.notes);
    }
  );

  it.each([
    ["создатель, но не исполнитель", "user-1", REQ_1],
    ["посторонний пользователь", "intruder-1", REQ_2],
  ])("403: %s не может менять статус", async (_label, userId, id) => {
    const { app, repo } = createApp();
    const before = (await repo.getById(id)).value!.status;

    const res = await request(app).patch(`/api/requests/${id}/status`).set(auth(userId)).send({ status: "CANCELLED" });

    expect(res.status).toBe(403);
    expect((await repo.getById(id)).value?.status).toBe(before);
  });

  it("mass assignment: кроме status и notes поля из тела не меняются", async () => {
    const { app, repo } = createApp();
    const before = (await repo.getById(REQ_1)).value!;

    const res = await request(app)
      .patch(`/api/requests/${REQ_1}/status`)
      .set(auth("admin-1", "ADMIN"))
      .send({ status: "IN_PROGRESS", title: "Взломано", creatorId: "user-9", assigneeId: "user-9", priority: "URGENT" });

    expect(res.status).toBe(200);
    const after = (await repo.getById(REQ_1)).value!;
    expect(after.status).toBe("IN_PROGRESS");
    expect(after.title).toBe(before.title);
    expect(after.creatorId).toBe(before.creatorId);
    expect(after.assigneeId).toBe(before.assigneeId);
    expect(after.priority).toBe(before.priority);
  });

  it("400 при невалидном статусе", async () => {
    const { app } = createApp();
    const res = await request(app).patch(`/api/requests/${REQ_1}/status`).set(auth("admin-1", "ADMIN")).send({ status: "DONE" });
    expect(res.status).toBe(400);
  });

  it("404 для несуществующей заявки", async () => {
    const { app } = createApp();
    const res = await request(app).patch("/api/requests/11111111-0000-4000-8000-0000000000ff/status").set(auth("admin-1", "ADMIN")).send({ status: "COMPLETED" });
    expect(res.status).toBe(404);
  });
});

describe("Удаление заявок не открыто", () => {
  it.each(["STAFF", "ADMIN"] as const)("DELETE /api/requests/:id для %s не удаляет заявку", async (role) => {
    const { app, repo } = createApp();
    const res = await request(app).delete(`/api/requests/${REQ_1}`).set(auth("staff-1", role));

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await repo.getById(REQ_1)).value).toBeTruthy();
  });
});
