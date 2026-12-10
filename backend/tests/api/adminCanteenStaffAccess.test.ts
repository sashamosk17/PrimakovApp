import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/mock/MockCanteenMenuRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

function authHeader(role: Role, userId = `${role.toLowerCase()}-1`) {
  const token = signToken({
    userId,
    email: `${userId}@primakov.school`,
    role,
    permissions: ROLE_PERMISSIONS[role] || [],
  });
  return { Authorization: `Bearer ${token}` };
}

function createApp() {
  const canteenRepo = new MockCanteenMenuRepository();
  const auditRepo = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      canteenMenuRepository: canteenRepo,
      auditRepository: auditRepo,
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, auditRepo };
}

async function createMenu(app: express.Express, role: Role) {
  const res = await request(app)
    .post("/api/admin/canteen/menu")
    .set(authHeader(role))
    .send({ date: "2026-11-20", mealType: "LUNCH" });
  return res;
}

async function waitForAudit(auditRepo: MockAuditRepository) {
  // Аудит пишется после "finish" ответа — даём событию отработать
  await new Promise((resolve) => setImmediate(resolve));
  const result = await auditRepo.getRecent();
  return result.isSuccess ? result.value : [];
}

describe("STAFF: меню столовой (/api/admin/canteen)", () => {
  it("STAFF создаёт меню и читает его по дате", async () => {
    const { app } = createApp();

    const menuRes = await createMenu(app, "STAFF");
    const getRes = await request(app).get("/api/admin/canteen/menu/2026-11-20").set(authHeader("STAFF"));

    expect(menuRes.status).toBe(200);
    expect(getRes.status).toBe(200);
  });

  it("STAFF добавляет, меняет и удаляет пункт меню", async () => {
    const { app } = createApp();
    const menuId = (await createMenu(app, "STAFF")).body.data.id;

    const created = await request(app)
      .post("/api/admin/canteen/items")
      .set(authHeader("STAFF"))
      .send({ menuId, name: "Борщ", price: 120 });
    const itemId = created.body.data.id;
    const updated = await request(app)
      .put(`/api/admin/canteen/items/${itemId}`)
      .set(authHeader("STAFF"))
      .send({ menuId, name: "Борщ со сметаной", price: 130 });
    const deleted = await request(app).delete(`/api/admin/canteen/items/${itemId}`).set(authHeader("STAFF"));

    expect(created.status).toBe(201);
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("Борщ со сметаной");
    expect(deleted.status).toBe(200);
  });

  it("STAFF копирует рацион на неделю", async () => {
    const { app } = createApp();

    const res = await request(app)
      .post("/api/admin/canteen/copy-week")
      .set(authHeader("STAFF"))
      .send({ fromWeekStart: "2026-11-09", toWeekStart: "2026-11-16" });

    expect(res.status).toBe(200);
  });

  it("изменение меню сотрудником попадает в журнал аудита как CANTEEN", async () => {
    const { app, auditRepo } = createApp();

    await createMenu(app, "STAFF");
    const logs = await waitForAudit(auditRepo);

    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ userId: "staff-1", action: "CREATE_CANTEEN", entity: "CANTEEN" });
  });

  it("STAFF с невалидным телом получает 400", async () => {
    const { app } = createApp();

    const res = await request(app)
      .post("/api/admin/canteen/menu")
      .set(authHeader("STAFF"))
      .send({ date: "не дата", mealType: "LUNCH" });

    expect(res.status).toBe(400);
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s не меняет меню → 403", async (role) => {
    const { app, auditRepo } = createApp();

    const res = await createMenu(app, role);
    const getRes = await request(app).get("/api/admin/canteen/menu/2026-11-20").set(authHeader(role));

    expect(res.status).toBe(403);
    expect(getRes.status).toBe(403);
    expect(await waitForAudit(auditRepo)).toHaveLength(0);
  });

  it("без токена → 401", async () => {
    const { app } = createApp();

    const res = await request(app).post("/api/admin/canteen/menu").send({ date: "2026-11-20", mealType: "LUNCH" });

    expect(res.status).toBe(401);
  });

  it("ADMIN по-прежнему управляет меню, мутация пишется в аудит один раз", async () => {
    const { app, auditRepo } = createApp();

    const res = await createMenu(app, "ADMIN");
    const logs = await waitForAudit(auditRepo);

    expect(res.status).toBe(200);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ userId: "admin-1", action: "CREATE_CANTEEN" });
  });
});

describe("STAFF: остальные /api/admin/* закрыты", () => {
  it.each([
    ["get", "/api/admin/dashboard"],
    ["get", "/api/admin/audit-logs"],
    ["get", "/api/admin/requests"],
    ["get", "/api/admin/ratings"],
    ["delete", "/api/admin/ratings/rating-1"],
    ["get", "/api/admin/subjects"],
    ["post", "/api/admin/subjects"],
    ["get", "/api/admin/schedules"],
    ["post", "/api/admin/schedules/lessons"],
    ["post", "/api/admin/announcements"],
    ["delete", "/api/admin/announcements/ann-1"],
    ["post", "/api/admin/grades/import"],
    ["get", "/api/admin/boarding/roster"],
    ["post", "/api/admin/users"],
    ["patch", "/api/admin/canteen/menu"],
    ["get", "/api/admin/canteen-other"],
    ["get", "/api/admin/canteen/unknown"],
  ] as const)("%s %s → 403", async (method, url) => {
    const { app, auditRepo } = createApp();

    const res = await request(app)[method](url).set(authHeader("STAFF")).send({});

    expect(res.status).toBe(403);
    expect(await waitForAudit(auditRepo)).toHaveLength(0);
  });
});
