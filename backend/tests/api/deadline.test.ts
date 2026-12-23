/**
 * API тесты для /api/deadlines + authMiddleware.
 * Покрываем: GET (без токена / с токеном), POST создание,
 * PATCH complete/uncomplete, 404 для несуществующего id,
 * а также поведение authMiddleware на защищённых маршрутах.
 */
import request from "supertest";
import express from "express";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { MockDeadlineRepository } from "../../src/infrastructure/database/mock/MockDeadlineRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Result } from "../../src/shared/Result";
import { authMiddleware } from "../../src/presentation/middleware/authMiddleware";
import { AuthenticatedRequest } from "../../src/presentation/types";

afterEach(() => jest.restoreAllMocks());

function createApp() {
  const deadlineRepo = new MockDeadlineRepository();
  const userRepo = new MockUserRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes(userRepo, userRepo.sessions));
  app.use("/api/deadlines", deadlineRoutes(deadlineRepo));
  app.use(errorHandlerMiddleware);
  return { app, deadlineRepo };
}

// Хелпер: получить токен через логин
async function getToken(
  app: express.Express,
  email = "ivan.petrov@primakov.school",
  password = "password123"
): Promise<string> {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password });
  return res.body.data.token as string;
}

type TestRole = "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN";
const OWNER = "user-1"; // владелец тестовых дедлайнов в MockDeadlineRepository
const auth = (userId: string, role: TestRole = "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});
const inDays = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();

// ───────────────────────────────────────────
// GET /api/deadlines
// ───────────────────────────────────────────
describe("GET /api/deadlines", () => {
  it("401 без токена (нет fallback на user-1)", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/deadlines");
    expect(res.status).toBe(401);
  });

  it("200 и дедлайны владельца токена с обязательными полями", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/deadlines").set(auth(OWNER));

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data.length).toBeGreaterThan(0);
    res.body.data.forEach((d: { id: string; title: string; status: string; userId: string; dueDate: string }) => {
      expect(d.id).toBeDefined();
      expect(d.title).toBeDefined();
      expect(d.dueDate).toBeDefined();
      expect(d.status).toBeDefined();
      expect(d.userId).toBe(OWNER);
    });
  });

  it("токен, полученный через /auth/login, принимается", async () => {
    const { app } = createApp();
    const token = await getToken(app);
    const res = await request(app).get("/api/deadlines").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it("IDOR: ?userId чужого пользователя игнорируется", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/deadlines?userId=${OWNER}`).set(auth("intruder-1"));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

// ───────────────────────────────────────────
// POST /api/deadlines
// ───────────────────────────────────────────
describe("POST /api/deadlines", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app)
      .post("/api/deadlines")
      .send({ title: "Дедлайн", description: "Описание", dueDate: inDays(3) });
    expect(res.status).toBe(401);
  });

  it("201, статус PENDING, предмет сохранён, владелец — из токена", async () => {
    const { app } = createApp();
    const res = await request(app)
      .post("/api/deadlines")
      .set(auth(OWNER))
      .send({ title: "Новый тестовый дедлайн", description: "Описание", dueDate: inDays(7), subject: "Химия" });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe("Новый тестовый дедлайн");
    expect(res.body.data.status).toBe("PENDING");
    expect(res.body.data.subject).toBe("Химия");
    expect(res.body.data.userId).toBe(OWNER);

    const list = await request(app).get("/api/deadlines").set(auth(OWNER));
    expect(list.body.data.map((d: { id: string; title: string; status: string; userId: string; dueDate: string }) => d.title)).toContain("Новый тестовый дедлайн");
  });

  it("201 без description: описание — пустая строка (BE-134)", async () => {
    const { app, deadlineRepo } = createApp();
    const saveSpy = jest.spyOn(deadlineRepo, "save");
    const res = await request(app)
      .post("/api/deadlines")
      .set(auth(OWNER))
      .send({ title: "Без описания", dueDate: inDays(2) });

    expect(res.status).toBe(201);
    expect(res.body.data.description).toBe("");
    expect(saveSpy.mock.calls[0][0].description).toBe("");
  });

  it("IDOR: userId в теле не позволяет создать дедлайн другому пользователю", async () => {
    const { app } = createApp();
    const title = "Подброшенный дедлайн";
    const res = await request(app)
      .post("/api/deadlines")
      .set(auth("intruder-1"))
      .send({ title, description: "описание", dueDate: inDays(3), userId: OWNER });

    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBe("intruder-1");
    const ownerList = await request(app).get("/api/deadlines").set(auth(OWNER));
    expect(ownerList.body.data.map((d: { id: string; title: string; status: string; userId: string; dueDate: string }) => d.title)).not.toContain(title);
  });
});

describe("Сбой БД в GET и POST /api/deadlines (BE-115)", () => {
  const DB_ERROR = 'relation "deadlines" does not exist';

  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("GET: 500 без текста ошибки БД, а не успех без данных", async () => {
    const { app, deadlineRepo } = createApp();
    jest.spyOn(deadlineRepo, "getByUser").mockResolvedValue(Result.fail(DB_ERROR));

    const res = await request(app).get("/api/deadlines").set(auth(OWNER));

    expect(res.status).toBe(500);
    expect(res.body.status).toBe("error");
    expect(JSON.stringify(res.body)).not.toContain(DB_ERROR);
  });

  it("GET: в лог попадает понятная причина", async () => {
    const { app, deadlineRepo } = createApp();
    jest.spyOn(deadlineRepo, "getByUser").mockResolvedValue(Result.fail(DB_ERROR));

    await request(app).get("/api/deadlines").set(auth(OWNER));

    expect(console.error).toHaveBeenCalledWith(
      "Unhandled error:",
      expect.stringContaining("Failed to get deadlines")
    );
  });

  it("POST: 500 без текста ошибки БД, а не ошибка клиента", async () => {
    const { app, deadlineRepo } = createApp();
    jest.spyOn(deadlineRepo, "save").mockResolvedValue(Result.fail(DB_ERROR));

    const res = await request(app)
      .post("/api/deadlines")
      .set(auth(OWNER))
      .send({ title: "Дедлайн", dueDate: inDays(3) });

    expect(res.status).toBe(500);
    expect(res.body.status).toBe("error");
    expect(JSON.stringify(res.body)).not.toContain(DB_ERROR);
  });
});

// ───────────────────────────────────────────
// PATCH /api/deadlines/:id/complete
// ───────────────────────────────────────────
describe("PATCH /api/deadlines/:deadlineId/complete", () => {
  async function pendingOf(deadlineRepo: MockDeadlineRepository) {
    const all = await deadlineRepo.getByUser(OWNER);
    const pending = all.value?.find((d) => d.status === "PENDING");
    if (!pending) throw new Error("Нет pending дедлайна в тестовых данных");
    return pending;
  }

  it("401 без токена", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`);
    expect(res.status).toBe(401);
  });

  it("без тела (старые APK): COMPLETED, повторно — снова PENDING", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    // мок отдаёт объект по ссылке, поэтому сохранение проверяем отдельно
    const update = jest.spyOn(deadlineRepo, "updateStatus");

    const first = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER));
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe("COMPLETED");

    const second = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER));
    expect(second.status).toBe(200);
    expect(second.body.data.status).toBe("PENDING");
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("явный статус: повтор не меняет ни статус, ни время выполнения (BE-151)", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    const update = jest.spyOn(deadlineRepo, "updateStatus");
    const send = (status: string) =>
      request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER)).send({ status });

    const first = await send("COMPLETED");
    const retry = await send("COMPLETED");

    expect([first.status, retry.status]).toEqual([200, 200]);
    expect(first.body.data.status).toBe("COMPLETED");
    expect(retry.body.data).toEqual(first.body.data);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("явный статус PENDING снимает отметку, повтор её не возвращает (BE-151)", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    const send = (status: string) =>
      request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER)).send({ status });
    await send("COMPLETED");

    const undo = await send("PENDING");
    const retry = await send("PENDING");

    expect([undo.body.data.status, retry.body.data.status]).toEqual(["PENDING", "PENDING"]);
    expect((await deadlineRepo.findById(pending.id))?.completedAt).toBeUndefined();
  });

  it.each([{ status: "OVERDUE" }, { status: null }, { status: "completed" }, { completed: true }])(
    "400 на неверное тело, статус не меняется: %j (BE-151)",
    async (body) => {
      const { app, deadlineRepo } = createApp();
      const pending = await pendingOf(deadlineRepo);

      const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER)).send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect((await deadlineRepo.findById(pending.id))?.status).toBe("PENDING");
    }
  );

  it("404, если дедлайн исчез между чтением и записью (BE-151)", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    jest.spyOn(deadlineRepo, "findById").mockImplementation(async () => {
      Reflect.set(deadlineRepo, "deadlines", []);
      return pending;
    });

    const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER));

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Deadline not found");
  });

  it("IDOR: явный статус не даёт доступа к чужому дедлайну (BE-151)", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);

    const res = await request(app)
      .patch(`/api/deadlines/${pending.id}/complete`)
      .set(auth("intruder-1"))
      .send({ status: "PENDING" });

    expect(res.status).toBe(404);
  });

  it("IDOR: чужой пользователь получает 404, статус не меняется", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);

    const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth("intruder-1"));

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Deadline not found");
    expect((await deadlineRepo.findById(pending.id))?.status).toBe("PENDING");
  });

  it.each(["TEACHER", "ADMIN", "SUPERADMIN"] as const)(
    "IDOR: роль %s не может отметить чужой дедлайн",
    async (role) => {
      const { app, deadlineRepo } = createApp();
      const pending = await pendingOf(deadlineRepo);
      const update = jest.spyOn(deadlineRepo, "updateStatus");

      const res = await request(app)
        .patch(`/api/deadlines/${pending.id}/complete`)
        .set(auth("intruder-1", role));

      expect(res.status).toBe(404);
      expect((await deadlineRepo.findById(pending.id))?.status).toBe("PENDING");
      expect(update).not.toHaveBeenCalled();
    }
  );

  it("404 для несуществующего deadlineId", async () => {
    const { app } = createApp();
    const res = await request(app)
      .patch("/api/deadlines/00000000-0000-4000-8000-000000000000/complete")
      .set(auth(OWNER));

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Deadline not found");
  });

  it.each(["non-existent-id", "1", "00000000-0000-4000-8000-00000000000z"])(
    "400 для не-UUID deadlineId, репозиторий не вызывается: %s",
    async (deadlineId) => {
      const { app, deadlineRepo } = createApp();
      const find = jest.spyOn(deadlineRepo, "findById");

      const res = await request(app).patch(`/api/deadlines/${deadlineId}/complete`).set(auth(OWNER));

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(find).not.toHaveBeenCalled();
    }
  );

  it("500 без текста ошибки БД, если чтение дедлайна упало", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(deadlineRepo, "findById").mockRejectedValue(new Error("db down"));

    const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER));

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("db down");
  });

  it("500, если сохранение статуса упало", async () => {
    const { app, deadlineRepo } = createApp();
    const pending = await pendingOf(deadlineRepo);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(deadlineRepo, "updateStatus").mockResolvedValue(Result.fail("Failed to update deadline"));

    const res = await request(app).patch(`/api/deadlines/${pending.id}/complete`).set(auth(OWNER));

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

// ───────────────────────────────────────────
// POST /api/deadlines/check-alerts
// ───────────────────────────────────────────
describe("POST /api/deadlines/check-alerts", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/deadlines/check-alerts");
    expect(res.status).toBe(401);
  });

  it.each(["STUDENT", "TEACHER"] as const)("403 для роли %s", async (role) => {
    const { app } = createApp();
    const res = await request(app).post("/api/deadlines/check-alerts").set(auth("u-x", role));
    expect(res.status).toBe(403);
  });
});

// ───────────────────────────────────────────
// authMiddleware — защита маршрутов
// ───────────────────────────────────────────
describe("authMiddleware", () => {
  // Создаём приложение с защищённым маршрутом для тестирования middleware
  function createProtectedApp() {
    const app = express();
    app.use(express.json());

    app.get("/protected", authMiddleware, (_req: AuthenticatedRequest, res: express.Response) => {
      res.json({ status: "success", userId: _req.user?.userId });
    });
    app.use(errorHandlerMiddleware);
    return app;
  }

  it("401 если токен не передан", async () => {
    const app = createProtectedApp();
    const res = await request(app).get("/protected");

    expect(res.status).toBe(401);
  });

  it("401 если передан некорректный токен", async () => {
    const app = createProtectedApp();
    const res = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer this.is.not.a.token");

    expect(res.status).toBe(401);
  });

  it("401 если заголовок Authorization без Bearer", async () => {
    const app = createProtectedApp();
    const token = signToken({ userId: "user-1", email: "ivan.petrov@primakov.school", role: "STUDENT", permissions: [] });

    const res = await request(app)
      .get("/protected")
      .set("Authorization", token); // без "Bearer "

    expect(res.status).toBe(401);
  });

  it("200 с валидным JWT токеном", async () => {
    const app = createProtectedApp();
    const token = signToken({ userId: "user-1", email: "ivan.petrov@primakov.school", role: "STUDENT", permissions: [] });

    const res = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.userId).toBe("user-1");
  });
});
