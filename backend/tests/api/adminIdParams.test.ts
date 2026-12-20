/**
 * BE-90: каждый `:id` в маршрутах админки — UUID; иначе 400 VALIDATION_ERROR до контроллера
 * (раньше не-UUID доходил до Postgres: ошибка 22P02 → 500 или невнятный 400).
 */
import request from "supertest";
import express from "express";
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
  route?: { path: string; methods: Record<string, boolean> };
}

const UUID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";

/** Метод, путь, тело, проходящее схему маршрута (чтобы 400 давал именно `:id`). */
const ROUTES: [Method, string, object?][] = [
  ["get", "/users/:id/profile"],
  ["put", "/users/:id", { firstName: "Имя" }],
  ["patch", "/users/:id", { firstName: "Имя" }],
  ["patch", "/users/:id/status", { isActive: true }],
  ["delete", "/users/:id"],
  ["post", "/users/:id/reset-password"],
  ["patch", "/requests/:id", { status: "IN_PROGRESS" }],
  ["patch", "/ratings/:id/status", { status: "HIDDEN" }],
  ["delete", "/ratings/:id"],
  ["delete", "/subjects/:id"],
  ["get", "/teachers/:teacherId/subjects"],
  ["post", "/teachers/:teacherId/subjects", { subjectId: UUID }],
  ["delete", "/teachers/:teacherId/subjects/:subjectId"],
  ["patch", "/schedules/lessons/:id/substitute", { newTeacherId: UUID }],
  ["delete", "/schedules/:scheduleId/lessons/:lessonId"],
  ["put", "/announcements/:id", { title: "Заголовок" }],
  ["delete", "/announcements/:id"],
  ["put", "/canteen/items/:id", { menuId: UUID, name: "Суп" }],
  ["delete", "/canteen/items/:id"],
];

const createRouter = () =>
  adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  });

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", createRouter());
  app.use(errorHandlerMiddleware);
  return app;
}

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "admin@primakov.school", role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});

const paramNames = (path: string) => [...path.matchAll(/:(\w+)/g)].map((match) => match[1]);

/** По одному случаю на каждый параметр: он не UUID, остальные — UUID. */
const CASES = ROUTES.flatMap(([method, path, body]) =>
  paramNames(path).map((param) => ({
    method,
    path,
    param,
    body,
    url: path.replace(/:(\w+)/g, (_match, name: string) => (name === param ? "not-a-uuid" : UUID)),
  }))
);

describe("Админка: `:id` — UUID (BE-90)", () => {
  it.each(CASES)("400 VALIDATION_ERROR: $method $path, $param не UUID", async ({ method, url, param, body }) => {
    const res = await request(createApp())[method](`/api/admin${url}`).set(auth("ADMIN")).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.map((detail: { field: string }) => detail.field)).toEqual([param]);
  });

  it.each(CASES)("UUID проходит проверку: $method $path ($param)", async ({ method, path, body }) => {
    const res = await request(createApp())[method](`/api/admin${path.replace(/:\w+/g, UUID)}`).set(auth("ADMIN")).send(body);

    expect(res.body.error?.code).not.toBe("VALIDATION_ERROR");
  });

  it.each(CASES)("403, а не 400, без роли: $method $path ($param)", async ({ method, url, body }) => {
    const res = await request(createApp())[method](`/api/admin${url}`).set(auth("STUDENT")).send(body);

    expect(res.status).toBe(403);
  });

  it("таблица покрывает все маршруты с параметром (`:date` — не идентификатор)", () => {
    const declared = (createRouter().stack as unknown as RouteLayer[]).flatMap(({ route }) =>
      route && paramNames(route.path).some((name) => name !== "date")
        ? Object.keys(route.methods).map((method) => `${method} ${route.path}`)
        : []
    );

    expect(declared.sort()).toEqual(ROUTES.map(([method, path]) => `${method} ${path}`).sort());
  });
});
