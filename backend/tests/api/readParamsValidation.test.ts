/**
 * BE-145: параметры пользовательских GET проверяются до хранилища — дата строго `YYYY-MM-DD` и существует,
 * id — UUID, этаж — целое; NUL-байт и битая кодировка в адресе → 400, а не ошибка БД.
 */
import request from "supertest";
import express from "express";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { rejectMalformedUrl } from "../../src/presentation/middleware/malformedUrlMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { canteenRoutes } from "../../src/presentation/routes/canteenRoutes";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { roomRoutes } from "../../src/presentation/routes/roomRoutes";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRoomRepository } from "../../src/infrastructure/database/memory/MockRoomRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { signToken } from "../../src/shared/utils/jwt";

const ID = "3f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";
const auth = {
  Authorization: `Bearer ${signToken({ userId: ID, email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

function createContext() {
  const canteen = new MockCanteenMenuRepository();
  const requests = new MockRequestRepository();
  const rooms = new MockRoomRepository();
  const schedules = new MockScheduleRepository();
  const users = new MockUserRepository();
  const spies = [
    jest.spyOn(canteen, "getByDate"), jest.spyOn(canteen, "getByDateAndMealType"), jest.spyOn(requests, "getById"),
    jest.spyOn(rooms, "getByFloor"), jest.spyOn(rooms, "getByNumber"), jest.spyOn(schedules, "getScheduleByDate"),
    jest.spyOn(schedules, "getScheduleByUserId"), jest.spyOn(users, "findById"), jest.spyOn(users, "findAll"),
  ];
  const app = express();
  app.use(rejectMalformedUrl);
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users, requestRepository: requests, ratingRepository: new MockRatingRepository(),
    scheduleRepository: schedules, canteenMenuRepository: canteen,
  }));
  app.use("/api/canteen", canteenRoutes(canteen));
  app.use("/api/requests", requestRoutes(requests));
  app.use("/api/rooms", roomRoutes(rooms));
  app.use("/api/schedule", scheduleRoutes(schedules, users));
  app.use("/api/users", userRoutes(users, { sessionRepository: users.sessions, scheduleRepository: schedules }));
  app.use(errorHandlerMiddleware);
  return { app, spies };
}

const BAD_DATES = ["2026-13-45", "2026-02-30", "1", "0000-01-01", "2026-12-22T10:00:00Z", "abc"];

describe("Параметры чтений (BE-145)", () => {
  afterEach(() => jest.restoreAllMocks());

  const invalid = [
    ...BAD_DATES.flatMap((date) => [
      `/schedule/10A/${date}`,
      `/schedule/user/${ID}/${date}`,
      `/canteen/menu/${date}`,
      `/canteen/menu/${date}/LUNCH`,
      `/admin/canteen/menu/${date}`,
      `/users/${ID}/profile?date=${date}`,
      `/admin/users/${ID}/profile?date=${date}`,
    ]),
    `/users/${ID}/profile?date=2026-12-22&date=2026-12-23`,
    "/users/abc/profile",
    "/schedule/user/abc/2026-12-22",
    "/rooms/building/Main/floor/1abc",
    "/rooms/building/Main/floor/1.5",
    "/rooms/building/Main/floor/99999999999",
  ];

  it.each(invalid)("GET %s → 400 VALIDATION_ERROR без обращения к хранилищу", async (path) => {
    const { app, spies } = createContext();

    const res = await request(app).get(`/api${path}`).set(auth);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("PATCH /requests/abc/status → 400 без обращения к хранилищу (BE-188)", async () => {
    const { app, spies } = createContext();

    const res = await request(app).patch("/api/requests/abc/status").set(auth).send({ status: "COMPLETED" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it.each(["/rooms/1%00", "/users/directory?query=%00", "/rooms/%ZZ"])("GET %s → 400 INVALID_URL", async (path) => {
    const { app, spies } = createContext();

    const res = await request(app).get(`/api${path}`).set(auth);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_URL");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    "/schedule/10A/2026-12-22",
    "/canteen/menu/2028-02-29",
    "/rooms/building/Main/floor/-1",
    "/rooms/%D0%90-1",
    "/users/directory?query=100%25",
    `/users/directory?query=%ZZ`,
  ])("GET %s проходит проверку", async (path) => {
    const { app } = createContext();

    const res = await request(app).get(`/api${path}`).set(auth);

    expect([200, 404]).toContain(res.status);
  });

  it("пустая дата профиля (очищенное поле в админке) — как без даты", async () => {
    const { app } = createContext();

    const res = await request(app).get(`/api/users/${ID}/profile?date=`).set(auth);

    expect(res.status).toBe(404);
  });
});
