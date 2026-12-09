import request from "supertest";
import express from "express";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const VALID_AWARD = {
  house: "SOUTH",
  points: 20,
  category: "SPORTS",
  reason: "Победа в межшкольном турнире",
};

function tokenFor(role: Role): string {
  return signToken({
    userId: `${role.toLowerCase()}-hs-1`,
    email: `${role.toLowerCase()}.hs@primakov.school`,
    role,
    permissions: [],
  });
}

function createApp() {
  const houseRepo = new MockHouseRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/houses", houseRoutes(houseRepo));
  app.use(errorHandlerMiddleware);
  return { app, houseRepo };
}

describe("POST /api/houses/award — STAFF access (BE-24d)", () => {
  it.each<Role>(["STAFF", "TEACHER", "ADMIN", "SUPERADMIN"])(
    "%s awards house points → 200 and the transaction is saved",
    async (role) => {
      const { app, houseRepo } = createApp();

      const res = await request(app)
        .post("/api/houses/award")
        .set("Authorization", `Bearer ${tokenFor(role)}`)
        .send(VALID_AWARD);

      expect(res.status).toBe(200);
      const saved = await houseRepo.getRecentTransactions(100);
      expect(saved).toHaveLength(1);
      expect(saved[0].awardedBy).toBe(`${role.toLowerCase()}-hs-1`);
    }
  );

  it("STUDENT → 403 and nothing is saved", async () => {
    const { app, houseRepo } = createApp();

    const res = await request(app)
      .post("/api/houses/award")
      .set("Authorization", `Bearer ${tokenFor("STUDENT")}`)
      .send(VALID_AWARD);

    expect(res.status).toBe(403);
    expect(await houseRepo.getRecentTransactions(100)).toHaveLength(0);
  });

  it("without a token → 401 and nothing is saved", async () => {
    const { app, houseRepo } = createApp();

    const res = await request(app).post("/api/houses/award").send(VALID_AWARD);

    expect(res.status).toBe(401);
    expect(await houseRepo.getRecentTransactions(100)).toHaveLength(0);
  });

  it("STAFF with an invalid body → 400 (validation still applies)", async () => {
    const { app, houseRepo } = createApp();

    const res = await request(app)
      .post("/api/houses/award")
      .set("Authorization", `Bearer ${tokenFor("STAFF")}`)
      .send({ ...VALID_AWARD, points: 501 });

    expect(res.status).toBe(400);
    expect(await houseRepo.getRecentTransactions(100)).toHaveLength(0);
  });

  it("STAFF reads standings → 200", async () => {
    const { app } = createApp();

    const res = await request(app)
      .get("/api/houses/standings")
      .set("Authorization", `Bearer ${tokenFor("STAFF")}`);

    expect(res.status).toBe(200);
  });
});
