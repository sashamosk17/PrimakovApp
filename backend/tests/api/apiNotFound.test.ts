import express from "express";
import request from "supertest";
import { apiNotFound } from "../../src/presentation/middleware/apiNotFound";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { sessionGuard } from "../../src/presentation/middleware/sessionGuardMiddleware";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { signToken } from "../../src/shared/utils/jwt";

// Порядок как в main.ts: sessionGuard → роуты /api → apiNotFound → раздача админки → ошибки
function createApp() {
  const app = express();
  app.use("/api", sessionGuard(new MockUserRepository(), new MockSessionRepository()));
  app.get("/api/known", (_req, res) => res.json({ status: "success" }));
  app.use("/api", apiNotFound);
  app.get("*", (_req, res) => res.type("html").send("<html>admin</html>"));
  app.use(errorHandlerMiddleware);
  return app;
}

const NOT_FOUND = { status: "error", error: { code: "NOT_FOUND", message: "API route not found" } };

describe("Неизвестный /api/* (BE-168)", () => {
  it.each([
    ["get", "/api/unknown"],
    ["post", "/api/unknown/deep?x=1"],
    ["delete", "/api/known"],
    ["get", "/api"],
  ] as const)("%s %s без токена — 404 JSON", async (method, path) => {
    const res = await request(createApp())[method](path);

    expect(res.status).toBe(404);
    expect(res.type).toBe("application/json");
    expect(res.body).toEqual(NOT_FOUND);
  });

  it("с невалидным токеном — тоже 404, а не 401", async () => {
    const res = await request(createApp()).get("/api/unknown").set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
  });

  it("отозванная сессия — 401 от sessionGuard: клиент должен выйти", async () => {
    const token = signToken({ userId: "deleted-user", email: "x@primakov.school", role: "STUDENT", permissions: [] });

    const res = await request(createApp()).get("/api/unknown").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_REVOKED");
  });

  it("существующий роут и страницы админки не затронуты", async () => {
    const app = createApp();

    expect((await request(app).get("/api/known")).status).toBe(200);
    expect((await request(app).get("/users")).text).toContain("admin");
  });
});
