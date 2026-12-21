import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const VALID_LEAVE = {
  departureDate: "2026-10-30T17:00:00Z",
  returnDate: "2026-11-01T21:00:00Z",
  transportType: "SHUTTLE",
  guardianConfirmed: true,
};

function createApp() {
  const boardingRepo = new MockBoardingRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(boardingRepo));
  app.use(errorHandlerMiddleware);

  const studentToken = signToken({
    userId: "student-v-1",
    email: "student.v@primakov.school",
    role: "STUDENT",
    permissions: [],
  });
  const adminToken = signToken({
    userId: "admin-v-1",
    email: "admin.v@primakov.school",
    role: "ADMIN",
    permissions: [],
  });

  return { app, boardingRepo, studentToken, adminToken };
}

const freezeTime = (iso: string) =>
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setTimeout", "clearTimeout",
      "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"],
  });
afterEach(() => jest.useRealTimers());

describe("Boarding mutations validation (BE-26)", () => {
  describe("POST /api/boarding/check-in", () => {
    const post = (body: unknown) => {
      const ctx = createApp();
      return { ctx, req: request(ctx.app).post("/api/boarding/check-in").set("Authorization", `Bearer ${ctx.studentToken}`).send(body as object) };
    };

    it.each([
      ["notes too long", { notes: "x".repeat(501) }],
      ["notes not a string", { notes: 42 }],
      ["latitude out of range", { latitude: 91 }],
      ["longitude out of range", { longitude: -181 }],
      ["latitude not a number", { latitude: "55.7" }],
      ["unknown field (status)", { status: "PRESENT" }],
      ["unknown field (studentId)", { studentId: "other-student" }],
    ])("returns 400 on %s", async (_name, body) => {
      const { ctx, req } = post(body);
      const res = await req;

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect((await ctx.boardingRepo.getStudentStatus("student-v-1", new Date())).lastCheckIn).toBeUndefined();
    });

    it("accepts nulls the mobile client sends for empty fields", async () => {
      freezeTime("2026-11-02T20:00:00+03:00");
      const { req } = post({ notes: null, latitude: null, longitude: null });
      const res = await req;

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("PRESENT");
    });

    it("accepts empty body and valid coordinates", async () => {
      freezeTime("2026-11-02T20:00:00+03:00");
      const empty = await post({}).req;
      const withCoords = await post({ notes: "Корпус 1", latitude: 55.7, longitude: 37.2 }).req;

      expect(empty.status).toBe(200);
      expect(withCoords.status).toBe(200);
    });
  });

  describe("POST /api/boarding/leave-request", () => {
    it.each([
      ["missing departureDate", { ...VALID_LEAVE, departureDate: undefined }],
      ["missing returnDate", { ...VALID_LEAVE, returnDate: undefined }],
      ["unparseable date", { ...VALID_LEAVE, departureDate: "not-a-date" }],
      ["date longer than column (50)", { ...VALID_LEAVE, returnDate: "2026-11-01T21:00:00Z" + " ".repeat(40) + "x" }],
      ["padded date longer than column (trim must not hide length)", { ...VALID_LEAVE, departureDate: " ".repeat(60) + "2026-10-30" }],
      ["return before departure", { ...VALID_LEAVE, departureDate: "2026-11-02T10:00:00Z", returnDate: "2026-11-01T10:00:00Z" }],
      ["invalid transportType", { ...VALID_LEAVE, transportType: "PLANE" }],
      ["guardianConfirmed not boolean", { ...VALID_LEAVE, guardianConfirmed: "yes" }],
      ["unknown field (status)", { ...VALID_LEAVE, status: "APPROVED" }],
      ["unknown field (studentId)", { ...VALID_LEAVE, studentId: "other-student" }],
    ])("returns 400 on %s", async (_name, body) => {
      const { app, boardingRepo, studentToken } = createApp();
      const res = await request(app)
        .post("/api/boarding/leave-request")
        .set("Authorization", `Bearer ${studentToken}`)
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(await boardingRepo.getLeaveRequests({ limit: 100 })).toHaveLength(0);
    });

    it("accepts local ISO dates without timezone (Flutter toIso8601String)", async () => {
      const { app, studentToken } = createApp();
      const res = await request(app)
        .post("/api/boarding/leave-request")
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ departureDate: "2026-10-30T17:00:00.000", returnDate: "2026-11-01T21:00:00.000", transportType: "PARENTS" });

      expect(res.status).toBe(200);
      expect(res.body.data.guardianConfirmed).toBe(false);
    });
  });

  describe("PATCH /api/boarding/admin/leave-requests/:id/status", () => {
    async function createLeave(app: express.Express, token: string): Promise<string> {
      const res = await request(app)
        .post("/api/boarding/leave-request")
        .set("Authorization", `Bearer ${token}`)
        .send(VALID_LEAVE);
      return res.body.data.id;
    }

    it("returns 400 when :id is not a uuid", async () => {
      const { app, adminToken } = createApp();
      const res = await request(app)
        .patch("/api/boarding/admin/leave-requests/not-a-uuid/status")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "APPROVED" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it.each([
      ["missing status", {}],
      ["status PENDING", { status: "PENDING" }],
      ["lowercase status", { status: "approved" }],
      ["unknown field", { status: "APPROVED", studentId: "x" }],
    ])("returns 400 on %s and keeps the request PENDING", async (_name, body) => {
      const { app, boardingRepo, studentToken, adminToken } = createApp();
      const id = await createLeave(app, studentToken);

      const res = await request(app)
        .patch(`/api/boarding/admin/leave-requests/${id}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      const [stored] = await boardingRepo.getLeaveRequests({ limit: 100 });
      expect(stored.toJSON().status).toBe("PENDING");
    });

    it("student still gets 403 before validation", async () => {
      const { app, studentToken } = createApp();
      const res = await request(app)
        .patch("/api/boarding/admin/leave-requests/not-a-uuid/status")
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ status: "BOGUS" });

      expect(res.status).toBe(403);
    });

    it("approves with a valid uuid and status", async () => {
      const { app, studentToken, adminToken } = createApp();
      const id = await createLeave(app, studentToken);

      const res = await request(app)
        .patch(`/api/boarding/admin/leave-requests/${id}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "REJECTED" });

      expect(res.status).toBe(200);
    });
  });
});
