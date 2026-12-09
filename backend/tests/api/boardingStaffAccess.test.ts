/**
 * BE-24a (+ BE-72): служебные маршруты пансиона — реестр отметок (включая отсутствующих
 * после отбоя), заявки на выезд и смена их статуса. Доступ: STAFF, TEACHER, ADMIN, SUPERADMIN;
 * STUDENT → 403, без токена → 401.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";

const LEAVE_ID = "11111111-1111-4111-8111-111111111111";

async function createApp() {
  const repo = new MockBoardingRepository();
  await repo.createLeaveRequest(
    new WeekendLeaveRequest(
      LEAVE_ID,
      "student-b-1",
      "2026-10-30T17:00:00Z",
      "2026-11-01T21:00:00Z",
      "PARENTS",
      "PENDING",
      true
    )
  );
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({
    userId: `${role.toLowerCase()}-1`,
    email: `${role.toLowerCase()}-1@primakov.school`,
    role,
    permissions: ROLE_PERMISSIONS[role],
  })}`,
});

const STAFF_ROLES: Role[] = ["STAFF", "TEACHER", "ADMIN", "SUPERADMIN"];

describe("Пансион: служебные маршруты по ролям", () => {
  describe.each(STAFF_ROLES)("%s", (role) => {
    it("читает реестр отметок → 200", async () => {
      const { app } = await createApp();
      const res = await request(app).get("/api/boarding/admin/roster").set(auth(role));
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it("читает заявки на выезд → 200", async () => {
      const { app } = await createApp();
      const res = await request(app).get("/api/boarding/admin/leave-requests").set(auth(role));
      expect(res.status).toBe(200);
      expect(res.body.data.some((r: { id: string }) => r.id === LEAVE_ID)).toBe(true);
    });

    it("меняет статус заявки на выезд → 200", async () => {
      const { app, repo } = await createApp();
      const res = await request(app)
        .patch(`/api/boarding/admin/leave-requests/${LEAVE_ID}/status`)
        .set(auth(role))
        .send({ status: "APPROVED" });
      expect(res.status).toBe(200);
      const [stored] = await repo.getLeaveRequests();
      expect(stored.status).toBe("APPROVED");
    });
  });

  describe("STUDENT", () => {
    it.each([
      ["get", "/api/boarding/admin/roster"],
      ["get", "/api/boarding/admin/leave-requests"],
      ["patch", `/api/boarding/admin/leave-requests/${LEAVE_ID}/status`],
    ] as const)("%s %s → 403", async (method, path) => {
      const { app } = await createApp();
      const res = await request(app)[method](path).set(auth("STUDENT")).send({ status: "APPROVED" });
      expect(res.status).toBe(403);
    });

    it("не меняет статус чужой заявки", async () => {
      const { app, repo } = await createApp();
      await request(app)
        .patch(`/api/boarding/admin/leave-requests/${LEAVE_ID}/status`)
        .set(auth("STUDENT"))
        .send({ status: "APPROVED" });
      const [stored] = await repo.getLeaveRequests();
      expect(stored.status).toBe("PENDING");
    });
  });

  describe("без токена", () => {
    it.each([
      ["get", "/api/boarding/admin/roster"],
      ["get", "/api/boarding/admin/leave-requests"],
      ["patch", `/api/boarding/admin/leave-requests/${LEAVE_ID}/status`],
    ] as const)("%s %s → 401", async (method, path) => {
      const { app } = await createApp();
      const res = await request(app)[method](path).send({ status: "APPROVED" });
      expect(res.status).toBe(401);
    });
  });
});
