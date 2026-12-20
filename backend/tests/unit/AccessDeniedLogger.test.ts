/** BE-95: каждый ответ 403 оставляет строку в серверном логе — кто, какая роль, метод и путь, без тела. */
import request from "supertest";
import express, { NextFunction, Request, Response } from "express";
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
});
