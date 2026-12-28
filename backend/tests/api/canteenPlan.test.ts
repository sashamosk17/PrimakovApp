/** BE-291, BE-292: доступ, проверка ввода и ответы маршрутов готовых меню и недель. */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockCanteenPlanRepository } from "../../src/infrastructure/database/memory/MockCanteenPlanRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const SOUP = "11111111-1111-4111-8111-111111111111";
const BASE = "/api/admin/canteen";
const MONDAY = "2026-12-28";
const as = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "a@primakov.school", role, permissions: [] })}`,
});
const item = { day: 2, mealType: "LUNCH", dishId: SOUP };

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    canteenPlanRepository: new MockCanteenPlanRepository({ [SOUP]: "Суп" }),
  }));
  app.use(errorHandlerMiddleware);
  const send = (method: "get" | "post" | "put" | "delete", path: string, body?: object, role: Role = "STAFF") =>
    request(app)[method](BASE + path).set(as(role)).send(body);
  return { app, send };
}

describe("Готовые меню и недели столовой", () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T09:00:00Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout"] }));
  afterEach(() => jest.useRealTimers());

  it("STAFF создаёт меню, расставляет его и правит неделю", async () => {
    const { send } = createApp();
    const created = await send("post", "/presets", { name: " Меню 1 ", items: [item] });
    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("Меню 1");

    const assigned = await send("post", "/weeks/assign", { from: MONDAY, to: "2027-01-04", presetIds: [created.body.data.id] });
    expect(assigned.body.data).toEqual({ filled: 2, skipped: 0 });

    const saved = await send("put", `/weeks/${MONDAY}`, { items: [{ ...item, day: 3 }] });
    expect(saved.body.data).toMatchObject({ weekStart: MONDAY, isCustomized: true, items: [{ day: 3, name: "Суп" }] });
    const weeks = await send("get", `/weeks?from=${MONDAY}&count=2`);
    expect(weeks.body.data.map((week: { isCustomized: boolean }) => week.isCustomized)).toEqual([true, false]);
  });

  it("одинаковые названия меню — 409, нет меню — 404", async () => {
    const { send } = createApp();
    await send("post", "/presets", { name: "Меню 1", items: [] });
    expect((await send("post", "/presets", { name: "меню 1", items: [] })).status).toBe(409);
    expect((await send("put", `/presets/${SOUP}`, { name: "Меню 2", items: [] })).status).toBe(404);
    expect((await send("delete", `/presets/${SOUP}`)).status).toBe(404);
    expect((await send("post", "/weeks/assign", { from: MONDAY, to: MONDAY, presetIds: [SOUP] })).status).toBe(404);
  });

  it.each([
    ["post", "/presets", { name: "", items: [] }],
    ["post", "/presets", { name: "М", items: [{ ...item, day: 8 }] }],
    ["post", "/presets", { name: "М", items: [item, item] }],
    ["post", "/presets", { name: "М", items: [{ ...item, dishId: "22222222-2222-4222-8222-222222222222" }] }],
    ["put", "/presets/x", { name: "М", items: [] }],
    ["put", "/weeks/2026-12-29", { items: [] }],
    ["put", "/weeks/2026-12-21", { items: [] }],
    ["put", "/weeks/2030-01-07", { items: [] }],
    ["post", "/weeks/assign", { from: "2027-01-04", to: MONDAY, presetIds: [SOUP] }],
    ["post", "/weeks/assign", { from: MONDAY, to: MONDAY, presetIds: [] }],
    ["get", "/weeks?from=2026-12-29", undefined],
    ["get", `/weeks?from=${MONDAY}&count=1000`, undefined],
  ] as const)("%s %s с неверными данными — 400", async (method, path, body) => {
    expect((await createApp().send(method, path, body)).status).toBe(400);
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s — 403 на всех маршрутах", async (role) => {
    const { send } = createApp();
    const statuses = await Promise.all([
      send("get", "/presets", undefined, role),
      send("post", "/presets", { name: "М", items: [] }, role),
      send("put", `/presets/${SOUP}`, { name: "М", items: [] }, role),
      send("delete", `/presets/${SOUP}`, undefined, role),
      send("get", `/weeks?from=${MONDAY}`, undefined, role),
      send("put", `/weeks/${MONDAY}`, { items: [] }, role),
      send("post", "/weeks/assign", { from: MONDAY, to: MONDAY, presetIds: [SOUP] }, role),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual(Array(7).fill(403));
  });
});
