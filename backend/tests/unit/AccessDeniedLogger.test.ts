/** BE-95: каждый ответ 403 оставляет строку в серверном логе — кто, какая роль, метод и путь, без тела. */
import request from "supertest";
import express, { NextFunction, Request, Response } from "express";
import http from "http";
import { EventEmitter, once } from "events";
import { AddressInfo } from "net";
import { sessionGuard } from "../../src/presentation/middleware/sessionGuardMiddleware";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import type { IUserRepository } from "../../src/domain/repositories/IUserRepository";
import type { AuthenticatedRequest } from "../../src/presentation/types";
import { Result } from "../../src/shared/Result";
import { accessDeniedLogger } from "../../src/presentation/middleware/accessDeniedLogger";
import { authMiddleware } from "../../src/presentation/middleware/authMiddleware";
import { requireRoles } from "../../src/presentation/middleware/rbacMiddleware";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const student = {
  Authorization: `Bearer ${signToken({ userId: "student-1", email: "student@primakov.school", role: "STUDENT", permissions: [] })}`,
};

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", accessDeniedLogger);
  const admin = express.Router();
  admin.use(authMiddleware, requireRoles("ADMIN"));
  app.use("/api/admin", admin);
  // Отказ «чужой объект»: контроллер отвечает сам, без AuthorizationError
  app.put("/api/stories/:id", authMiddleware, (_req: Request, res: Response) => res.status(403).json({ status: "error" }));
  app.get("/api/public-denied", (_req: Request, res: Response) => res.status(403).json({ status: "error" }));
  app.get("/api/ok", authMiddleware, (_req: Request, res: Response) => res.json({ status: "success" }));
  app.use((_req: Request, res: Response, _next: NextFunction) => res.status(404).end());
  app.use(errorHandlerMiddleware);
  return app;
}

describe("accessDeniedLogger (BE-95)", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  const entries = () => warn.mock.calls.map(([line]: [string]) => JSON.parse(line.replace("[ACCESS_DENIED] ", "")));

  it("отказ requireRoles: полный путь, метод и роль; без query, тела и email", async () => {
    const res = await request(createApp())
      .post("/api/admin/users?search=Иванов")
      .set(student)
      .send({ email: "victim@primakov.school" });

    expect(res.status).toBe(403);
    expect(entries()).toEqual([{ userId: "student-1", role: "STUDENT", method: "POST", path: "/api/admin/users" }]);
  });

  it("403 из контроллера тоже записывается", async () => {
    await request(createApp()).put("/api/stories/7").set(student).send({ title: "Чужая" });

    expect(entries()).toEqual([{ userId: "student-1", role: "STUDENT", method: "PUT", path: "/api/stories/7" }]);
  });

  it("403 без входа записывается с пустым пользователем", async () => {
    await request(createApp()).get("/api/public-denied");

    expect(entries()).toEqual([{ userId: null, role: null, method: "GET", path: "/api/public-denied" }]);
  });

  it("длинный путь обрезается до 200 символов", async () => {
    await request(createApp()).get(`/api/admin/${"a".repeat(5000)}`).set(student);

    expect(entries()[0].path).toHaveLength(200);
  });

  it("200, 401 и 404 не пишутся", async () => {
    const app = createApp();
    await request(app).get("/api/ok").set(student);
    await request(app).get("/api/ok");
    await request(app).get("/api/unknown").set(student);

    expect(warn).not.toHaveBeenCalled();
  });

  describe("отказ sessionGuard (BE-191)", () => {
    const account = {
      isActive: true,
      role: "STUDENT",
      passwordVersion: 0,
      mustChangePassword: true,
      isTemporaryPasswordExpired: () => false,
    };
    const userRepository = { findById: async () => Result.ok(account) } as unknown as IUserRepository;

    function createGuardedApp() {
      const app = express();
      app.use("/api", accessDeniedLogger, sessionGuard(userRepository, new MockSessionRepository()));
      app.get("/api/users/me", (req: AuthenticatedRequest, res: Response) => res.json({ user: req.user ?? null }));
      app.use(errorHandlerMiddleware);
      return app;
    }

    it("PASSWORD_CHANGE_REQUIRED пишется с userId и ролью", async () => {
      const res = await request(createGuardedApp()).get("/api/grades?studentName=Иванов").set(student);

      expect(res.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
      expect(entries()).toEqual([{ userId: "student-1", role: "STUDENT", method: "GET", path: "/api/grades" }]);
    });

    it("на пропущенном запросе req.user остаётся за authMiddleware", async () => {
      const res = await request(createGuardedApp()).get("/api/users/me").set(student);

      expect(res.body).toEqual({ user: null });
    });
  });

  describe("событие close (BE-191)", () => {
    function fakeExchange(statusCode: number) {
      const res = Object.assign(new EventEmitter(), { statusCode });
      const req = { method: "GET", originalUrl: "/api/x?q=1" } as AuthenticatedRequest;
      accessDeniedLogger(req, res as unknown as Response, () => undefined);
      return res;
    }

    it("403 без finish (обрыв) пишется", () => {
      fakeExchange(403).emit("close");

      expect(entries()).toEqual([{ userId: null, role: null, method: "GET", path: "/api/x" }]);
    });

    it("finish и следующий за ним close дают одну запись", () => {
      const res = fakeExchange(403);
      res.emit("finish");
      res.emit("close");

      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("обрыв без 403 ничего не пишет", () => {
      fakeExchange(200).emit("close");

      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe("настоящий HTTP-сервер (BE-191)", () => {
    let server: http.Server;
    let agent: http.Agent;
    let events: string[];
    let closed: Promise<unknown>[];
    let reached: () => void;
    let answered: () => void;

    beforeEach(async () => {
      events = [];
      closed = [];
      const app = express();
      app.use((_req: Request, res: Response, next: NextFunction) => {
        res.on("finish", () => events.push("finish"));
        closed.push(once(res, "close").then(() => events.push("close")));
        next();
      });
      app.use(accessDeniedLogger);
      app.get("/denied", (_req: Request, res: Response) => res.status(403).end());
      // Статус выставлен, но ответ не отправлен: клиент оборвёт соединение
      app.get("/hang/:status", (req: Request, res: Response) => {
        res.status(Number(req.params.status));
        reached();
      });
      // Соединение оборвано раньше, чем обработчик решил, чем ответить (BE-227)
      app.get("/late/:status", async (req: Request, res: Response) => {
        reached();
        await closed[0];
        res.status(Number(req.params.status)).json({ status: "error" });
        answered();
      });
      // 403 выставлен до обрыва, а ответ завершён после него
      app.get("/late-end", async (_req: Request, res: Response) => {
        res.status(403);
        reached();
        await closed[0];
        res.end();
        answered();
      });
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    });

    afterEach(async () => {
      agent.destroy();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    });

    const send = (path: string) =>
      http.get({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, path, agent });

    it("keep-alive: close приходит после finish, каждый отказ пишется один раз", async () => {
      const sockets = new Set<unknown>();
      for (let i = 0; i < 2; i += 1) {
        const req = send("/denied");
        req.on("socket", (socket) => sockets.add(socket));
        const [res] = await once(req, "response");
        await once(res.resume(), "end");
        await closed[i];
      }

      expect(sockets.size).toBe(1);
      expect(events).toEqual(["finish", "close", "finish", "close"]);
      expect(warn).toHaveBeenCalledTimes(2);
    });

    it.each([
      [403, 1],
      [200, 0],
    ])("обрыв до отправки ответа со статусом %i: записей %i", async (status, count) => {
      const handled = new Promise<void>((resolve) => (reached = resolve));
      const req = send(`/hang/${status}`);
      req.on("error", () => undefined);
      await handled;

      req.destroy();
      await closed[0];

      expect(events).toEqual(["close"]);
      expect(warn).toHaveBeenCalledTimes(count);
    });

    it.each([
      ["/late/403", 1],
      ["/late/200", 0],
      ["/late-end", 1],
    ])("обрыв раньше ответа %s: записей %i (BE-227)", async (path, count) => {
      const handled = new Promise<void>((resolve) => (reached = resolve));
      const done = new Promise<void>((resolve) => (answered = resolve));
      const req = send(path);
      req.on("error", () => undefined);
      await handled;

      req.destroy();
      await done;

      expect(entries()).toEqual(Array(count).fill({ userId: null, role: null, method: "GET", path }));
    });
  });
});
