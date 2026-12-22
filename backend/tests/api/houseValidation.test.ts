import request from "supertest";
import express from "express";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const VALID_AWARD = {
  house: "NORTH",
  points: 50,
  category: "OLYMPIAD",
  reason: "Призёр регионального этапа",
};

function createApp() {
  const houseRepo = new MockHouseRepository([{ id: "c4b18c64-42b7-4c07-b352-7f7229a4e99a", house: "NORTH" }]);
  const app = express();
  app.use(express.json());
  app.use("/api/houses", houseRoutes(houseRepo));
  app.use(errorHandlerMiddleware);

  const teacherToken = signToken({
    userId: "teacher-hv-1",
    email: "teacher.hv@primakov.school",
    role: "TEACHER",
    permissions: [],
  });
  const studentToken = signToken({
    userId: "student-hv-1",
    email: "student.hv@primakov.school",
    role: "STUDENT",
    permissions: [],
  });

  return { app, houseRepo, teacherToken, studentToken };
}

async function award(body: unknown, token?: string) {
  const ctx = createApp();
  const res = await request(ctx.app)
    .post("/api/houses/award")
    .set("Authorization", `Bearer ${token ?? ctx.teacherToken}`)
    .send(body as object);
  const saved = await ctx.houseRepo.getRecentTransactions(100);
  return { res, saved };
}

describe("POST /api/houses/award — validation (BE-27)", () => {
  it("accepts a valid body", async () => {
    const { res, saved } = await award(VALID_AWARD);

    expect(res.status).toBe(200);
    expect(saved).toHaveLength(1);
  });

  it("accepts studentId as UUID and as null (Flutter sends null)", async () => {
    const withId = await award({ ...VALID_AWARD, studentId: "c4b18c64-42b7-4c07-b352-7f7229a4e99a" });
    const withNull = await award({ ...VALID_AWARD, studentId: null });

    expect(withId.res.status).toBe(200);
    expect(withNull.res.status).toBe(200);
  });

  it("accepts the boundary values 1 and 500 points", async () => {
    expect((await award({ ...VALID_AWARD, points: 1 })).res.status).toBe(200);
    expect((await award({ ...VALID_AWARD, points: 500 })).res.status).toBe(200);
  });

  it.each([
    ["zero points", { ...VALID_AWARD, points: 0 }],
    ["negative points", { ...VALID_AWARD, points: -10 }],
    ["fractional points", { ...VALID_AWARD, points: 10.5 }],
    ["points above 500", { ...VALID_AWARD, points: 501 }],
    ["points as string", { ...VALID_AWARD, points: "50" }],
    ["missing points", { house: "NORTH", category: "OLYMPIAD", reason: "x" }],
    ["unknown house", { ...VALID_AWARD, house: "CENTER" }],
    ["lowercase house", { ...VALID_AWARD, house: "north" }],
    ["unknown category", { ...VALID_AWARD, category: "MUSIC" }],
    ["missing category", { house: "NORTH", points: 10, reason: "x" }],
    ["empty reason", { ...VALID_AWARD, reason: "" }],
    ["whitespace-only reason", { ...VALID_AWARD, reason: "   " }],
    ["reason longer than 500", { ...VALID_AWARD, reason: "a".repeat(501) }],
    ["reason as number", { ...VALID_AWARD, reason: 42 }],
    ["studentId not a UUID", { ...VALID_AWARD, studentId: "student-1" }],
    ["extra field awardedBy", { ...VALID_AWARD, awardedBy: "c4b18c64-42b7-4c07-b352-7f7229a4e99a" }],
    ["extra field createdAt", { ...VALID_AWARD, createdAt: "2020-01-01T00:00:00Z" }],
  ])("returns 400 VALIDATION_ERROR and saves nothing for %s", async (_name, body) => {
    const { res, saved } = await award(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(saved).toHaveLength(0);
  });

  it("checks the role before validating the body (STUDENT with invalid body → 403)", async () => {
    const ctx = createApp();
    const res = await request(ctx.app)
      .post("/api/houses/award")
      .set("Authorization", `Bearer ${ctx.studentToken}`)
      .send({ points: "oops" });

    expect(res.status).toBe(403);
  });
});
