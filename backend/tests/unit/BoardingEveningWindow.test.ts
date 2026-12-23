import express, { Express } from "express";
import request from "supertest";
import { AdminGetDashboardStatsUseCase } from "../../src/application/admin/AdminGetDashboardStatsUseCase";
import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { GetBoardingRosterUseCase } from "../../src/application/boarding/GetBoardingRosterUseCase";
import {
  assertBoardingHours,
  BoardingHours,
  DEFAULT_BOARDING_HOURS,
} from "../../src/application/boarding/curfewClock";
import { BoardingCheckIn } from "../../src/domain/entities/BoardingCheckIn";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

// BE-137: during curfew only check-ins made since 20:00 Moscow time of that evening count.

const msk = (dateTime: string) => new Date(`${dateTime}:00+03:00`);

const repoWithCheckIn = async (at: string): Promise<MockBoardingRepository> => {
  const repo = new MockBoardingRepository();
  await repo.checkIn(new BoardingCheckIn("c1", "s1", msk(at), "PRESENT"));
  return repo;
};

const dashboardRate = async (repo: MockBoardingRepository, hours?: BoardingHours): Promise<number> => {
  const stats = await new AdminGetDashboardStatsUseCase(
    new MockUserRepository(),
    new MockRequestRepository(),
    new MockRatingRepository(),
    undefined,
    undefined,
    repo,
    hours
  ).execute();
  return stats.value.metrics.boardingPresentRate;
};

afterEach(() => jest.useRealTimers());

describe("evening check-in window", () => {
  describe.each([
    ["08:00 check-in at 23:00", "2026-12-08T08:00", "2026-12-08T23:00", "ABSENT"],
    ["19:59 check-in at 23:00", "2026-12-08T19:59", "2026-12-08T23:00", "ABSENT"],
    ["20:00 check-in at 23:00", "2026-12-08T20:00", "2026-12-08T23:00", "PRESENT"],
    ["morning check-in at 21:00", "2026-12-08T08:00", "2026-12-08T21:00", "PRESENT"],
    ["morning check-in at 21:29", "2026-12-08T08:00", "2026-12-08T21:29", "PRESENT"],
    ["morning check-in at 21:30", "2026-12-08T08:00", "2026-12-08T21:30", "ABSENT"],
    ["last evening's check-in after midnight", "2026-12-08T20:00", "2026-12-09T00:30", "PRESENT"],
    ["last evening's check-in at 06:59", "2026-12-08T20:00", "2026-12-09T06:59", "PRESENT"],
    ["morning check-in after midnight", "2026-12-08T08:00", "2026-12-09T00:30", "ABSENT"],
    ["last evening's check-in at 07:00", "2026-12-08T20:00", "2026-12-09T07:00", "ABSENT"],
  ])("%s", (_name, checkedInAt, now, expected) => {
    it(`roster → ${expected}`, async () => {
      const repo = await repoWithCheckIn(checkedInAt);

      const roster = await new GetBoardingRosterUseCase(repo, () => msk(now)).execute();

      expect(roster.value[0].status).toBe(expected);
    });

    it(`dashboard → ${expected}`, async () => {
      freezeTime(msk(now).toISOString());

      expect(await dashboardRate(await repoWithCheckIn(checkedInAt))).toBe(expected === "PRESENT" ? 100 : 0);
    });
  });

  it.each([
    ["2026-12-08T08:00", ["s1"]],
    ["2026-12-08T19:59", ["s1"]],
    ["2026-12-08T20:00", []],
  ])("curfew worker at 23:00: check-in at %s → absences %j", async (checkedInAt, absent) => {
    const repo = await repoWithCheckIn(checkedInAt);

    const report = await new BoardingCurfewWorker(repo, undefined, { now: () => msk("2026-12-08T23:00") }).tick();

    expect(report.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(absent);
  });
});

describe("configured evening window reaches every consumer", () => {
  const hours: BoardingHours = { ...DEFAULT_BOARDING_HOURS, eveningCheckInFrom: "19:00" };
  const NOW = "2026-12-08T23:00";
  const adminToken = () =>
    signToken({ userId: "a1", email: "a1@primakov.school", role: "ADMIN", permissions: ROLE_PERMISSIONS.ADMIN });

  const get = async (app: Express, path: string) =>
    (await request(app).get(path).set("Authorization", `Bearer ${adminToken()}`)).body.data;

  it("curfew worker", async () => {
    const repo = await repoWithCheckIn("2026-12-08T19:30");

    const report = await new BoardingCurfewWorker(repo, undefined, {
      now: () => msk(NOW),
      eveningCheckInFrom: "19:00",
    }).tick();

    expect(report.value.presentCount).toBe(1);
  });

  it("GET /boarding/admin/roster", async () => {
    freezeTime(msk(NOW).toISOString());
    const app = express();
    app.use("/api/boarding", boardingRoutes(await repoWithCheckIn("2026-12-08T19:30"), undefined, { hours }));

    expect((await get(app, "/api/boarding/admin/roster"))[0].status).toBe("PRESENT");
  });

  it("GET /admin/boarding/roster and /admin/dashboard", async () => {
    freezeTime(msk(NOW).toISOString());
    const app = express();
    app.use(
      "/api/admin",
      adminRoutes({
        userRepository: new MockUserRepository(),
        requestRepository: new MockRequestRepository(),
        ratingRepository: new MockRatingRepository(),
        boardingRepository: await repoWithCheckIn("2026-12-08T19:30"),
        boardingHours: hours,
      })
    );

    expect((await get(app, "/api/admin/boarding/roster"))[0].status).toBe("PRESENT");
    expect((await get(app, "/api/admin/dashboard")).metrics.boardingPresentRate).toBe(100);
  });
});

describe("assertBoardingHours", () => {
  const withEvening = (eveningCheckInFrom: string) => () =>
    assertBoardingHours({ ...DEFAULT_BOARDING_HOURS, eveningCheckInFrom });

  it.each(["07:00", "20:00", "21:30"])("accepts %s", (value) => {
    expect(withEvening(value)).not.toThrow();
  });

  it.each(["21:31", "23:00", "00:00", "06:59"])("rejects %s: outside wake-up…curfew", (value) => {
    expect(withEvening(value)).toThrow("between");
  });

  it.each(["8pm", "20", "24:00", ""])("rejects malformed %j", (value) => {
    expect(withEvening(value)).toThrow("expected HH:MM");
  });

  it("the worker refuses such hours at construction", () => {
    expect(() => new BoardingCurfewWorker(new MockBoardingRepository(), undefined, { eveningCheckInFrom: "22:00" })).toThrow();
  });
});
