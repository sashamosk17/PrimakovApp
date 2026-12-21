/**
 * BE-24a (+ BE-72): служебные маршруты пансиона — реестр отметок (включая отсутствующих
 * после отбоя), заявки на выезд и смена их статуса. Доступ: STAFF, TEACHER, ADMIN, SUPERADMIN;
 * STUDENT → 403, без токена → 401.
 * BE-78: отметку и заявку на выезд подаёт только STUDENT — иначе сотрудник мог бы
 * подать заявку на себя и сам её одобрить.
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
import { freezeTime } from "../helpers/freezeTime";

const LEAVE_ID = "11111111-1111-4111-8111-111111111111";

// Даты заявок на выезд — в будущем относительно этих часов (BE-154)
beforeEach(() => freezeTime("2026-10-20T09:00:00Z"));
afterEach(() => jest.useRealTimers());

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
      const [stored] = await repo.getLeaveRequests({ limit: 100 });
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
      const [stored] = await repo.getLeaveRequests({ limit: 100 });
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

describe("Пансион: отметка и заявка на выезд — только STUDENT (BE-78)", () => {
  const leaveBody = {
    departureDate: "2026-10-30T17:00:00Z",
    returnDate: "2026-11-01T21:00:00Z",
    transportType: "PARENTS",
    guardianConfirmed: true,
  };

  describe.each(STAFF_ROLES)("%s", (role) => {
    it("не подаёт заявку на выезд → 403, запись не создаётся", async () => {
      const { app, repo } = await createApp();
      const before = (await repo.getLeaveRequests({ limit: 100 })).length;
      const res = await request(app).post("/api/boarding/leave-request").set(auth(role)).send(leaveBody);
      expect(res.status).toBe(403);
      expect(await repo.getLeaveRequests({ limit: 100 })).toHaveLength(before);
    });

    it("не отмечается в пансионе → 403, отметка не создаётся", async () => {
      const { app, repo } = await createApp();
      const res = await request(app).post("/api/boarding/check-in").set(auth(role)).send({});
      expect(res.status).toBe(403);
      expect((await repo.getStudentStatus(`${role.toLowerCase()}-1`, new Date())).lastCheckIn).toBeUndefined();
    });

    it("роль проверяется раньше тела: невалидное тело → 403, а не 400", async () => {
      const { app } = await createApp();
      const res = await request(app).post("/api/boarding/leave-request").set(auth(role)).send({});
      expect(res.status).toBe(403);
    });
  });

  it("STUDENT подаёт заявку и отмечается", async () => {
    const { app, repo } = await createApp();
    const leave = await request(app).post("/api/boarding/leave-request").set(auth("STUDENT")).send(leaveBody);
    const checkIn = await request(app).post("/api/boarding/check-in").set(auth("STUDENT")).send({});
    expect(leave.status).toBe(200);
    expect(checkIn.status).toBe(200);
    expect(await repo.getLeaveRequests({ studentId: "student-1", limit: 100 })).toHaveLength(1);
    expect((await repo.getStudentStatus("student-1", new Date())).lastCheckIn).toBeDefined();
  });
});
