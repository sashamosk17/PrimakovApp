/**
 * BE-137: отметка вне кампуса не запрещается, а помечается. Помету видит персонал в реестре;
 * сами координаты не сохраняются, не логируются и не возвращаются.
 */
import express from "express";
import request from "supertest";
import { CampusZone } from "../../src/domain/value-objects/CampusZone";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

const campus: CampusZone = { latitude: 55.75, longitude: 37.25, radiusMeters: 500 };
const ON = { latitude: 55.751234, longitude: 37.251234 };
const OFF = { latitude: 55.612345, longitude: 37.612345 };

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({
    userId: `${role.toLowerCase()}-1`,
    email: `${role.toLowerCase()}-1@primakov.school`,
    role,
    permissions: ROLE_PERMISSIONS[role],
  })}`,
});

function createApp(zone?: CampusZone) {
  const repo = new MockBoardingRepository();
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo, audit, { campus: zone }));
  app.use(errorHandlerMiddleware);
  const checkIn = (body: object) => request(app).post("/api/boarding/check-in").set(auth("STUDENT")).send(body);
  const rosterItem = async () =>
    (await request(app).get("/api/boarding/admin/roster").set(auth("STAFF"))).body.data[0];
  return { app, repo, audit, checkIn, rosterItem };
}

beforeEach(() => freezeTime("2026-12-08T17:30:00Z")); // 20:30 МСК
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("отметка в пансионе: на кампусе или нет", () => {
  it.each([
    ["на кампусе", campus, ON, "ON_CAMPUS"],
    ["вне кампуса", campus, OFF, "OFF_CAMPUS"],
    ["без координат", campus, {}, "UNKNOWN"],
    ["null в координатах (мобильный клиент)", campus, { latitude: null, longitude: null }, "UNKNOWN"],
    ["только одна координата", campus, { latitude: ON.latitude }, "UNKNOWN"],
    ["кампус не настроен", undefined, ON, "UNKNOWN"],
  ])("%s → 200, помета в реестре", async (_name, zone, body, expected) => {
    const { checkIn, rosterItem } = createApp(zone);

    const res = await checkIn(body);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("PRESENT");
    expect(await rosterItem()).toMatchObject({ status: "PRESENT", campusPresence: expected });
  });

  it("помета — от последней отметки", async () => {
    const { checkIn, rosterItem } = createApp(campus);
    await checkIn(OFF);
    freezeTime("2026-12-08T17:40:00Z");
    await checkIn(ON);

    expect((await rosterItem()).campusPresence).toBe("ON_CAMPUS");
  });

  it("у отсутствующего пометы нет", async () => {
    const { checkIn, rosterItem } = createApp(campus);
    await checkIn(ON);
    freezeTime("2026-12-09T09:00:00Z"); // следующий день

    const item = await rosterItem();

    expect(item.status).toBe("ABSENT");
    expect(item).not.toHaveProperty("campusPresence");
  });

  it("клиент не может прислать помету сам", async () => {
    const { checkIn } = createApp(campus);

    expect((await checkIn({ ...OFF, campusPresence: "ON_CAMPUS" })).status).toBe(400);
  });

  it("ученик не видит помету ни в ответе, ни в своём статусе", async () => {
    const { app, checkIn } = createApp(campus);

    const res = await checkIn(OFF);
    const status = await request(app).get("/api/boarding/my-status").set(auth("STUDENT"));

    expect(res.body.data).not.toHaveProperty("campusPresence");
    expect(status.status).toBe(200);
    expect(status.body.data.recentCheckIns).toHaveLength(1);
    expect(JSON.stringify(status.body)).not.toContain("CAMPUS");
  });

  it("координаты не попадают в хранилище, аудит, логи и ответ — и при сбое БД", async () => {
    const logged = (["log", "info", "warn", "error"] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => undefined)
    );
    const { repo, audit, checkIn } = createApp(campus);
    const save = jest.spyOn(repo, "checkIn");

    const ok = await checkIn(OFF);
    save.mockRejectedValueOnce(new Error("connection lost"));
    const failed = await checkIn(OFF);

    expect(ok.status).toBe(200);
    expect(failed.status).toBe(500);
    expect(save).toHaveBeenCalledTimes(2);
    const traces = JSON.stringify([
      save.mock.calls,
      (await audit.getRecent()).value,
      logged.map((spy) => spy.mock.calls),
      ok.body,
      failed.body,
    ]);
    expect(traces).not.toContain(String(OFF.latitude));
    expect(traces).not.toContain(String(OFF.longitude));
  });
});
