/**
 * BE-90: все параметры пути админки (кроме `:date`) — UUID; иначе 400 до контроллера,
 * а не ошибка типа Postgres (22P02). Маршруты берутся из самого роутера, поэтому новый
 * маршрут с параметром без `validateParams` уронит тест.
 */
import request from "supertest";
import express, { Router } from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";

type Method = "get" | "post" | "put" | "patch" | "delete";
interface RouteLayer {
  route?: { path: string; methods: Partial<Record<Method, boolean>> };
}

function buildRouter(): Router {
  return adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  });
}

const paramNames = (path: string) =>
  [...path.matchAll(/:(\w+)/g)].map((match) => match[1]).filter((name) => name !== "date");

const routesWithIds = (buildRouter().stack as unknown as RouteLayer[])
  .flatMap(({ route }) =>
    route ? (Object.keys(route.methods) as Method[]).map((method) => ({ method, path: route.path })) : []
  )
  .filter(({ path }) => paramNames(path).length > 0);

const bearer = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: `${role.toLowerCase()}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", buildRouter());
  app.use(errorHandlerMiddleware);
  return app;
}

describe("Параметры пути /api/admin/* — UUID (BE-90)", () => {
  it("список маршрутов с id не пуст", () => {
    expect(routesWithIds.length).toBeGreaterThanOrEqual(19);
  });

  it.each(routesWithIds)("400 VALIDATION_ERROR: $method $path", async ({ method, path }) => {
    const url = `/api/admin${path.replace(/:\w+/g, "not-a-uuid")}`;

    const res = await request(createApp())[method](url).set(bearer("ADMIN")).send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(paramNames(path));
  });

  it("UUID без номера версии допустим: запрос доходит до контроллера", async () => {
    const res = await request(createApp())
      .delete("/api/admin/users/00000000-0000-0000-0000-000000000001")
      .set(bearer("ADMIN"));

    expect(res.body.error?.code).not.toBe("VALIDATION_ERROR");
  });

  it("роль проверяется раньше формата: STUDENT получает 403", async () => {
    const res = await request(createApp()).delete("/api/admin/users/not-a-uuid").set(bearer("STUDENT"));

    expect(res.status).toBe(403);
  });
});
