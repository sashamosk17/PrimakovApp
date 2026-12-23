/**
 * BE-141: сбой хранилища в пансионе, Домах и заявках — 500 INTERNAL_ERROR без текста, причина в логе;
 * исключение репозитория не становится необработанным промисом.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { REQ_1, withUuidIds } from "../helpers/uuidIds";
import { freezeTime } from "../helpers/freezeTime";

const DB_ERROR = 'insert or update on table "boarding_check_ins" violates foreign key constraint';
const LEAVE_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const LEAVE = { departureDate: "2026-12-12", returnDate: "2026-12-13", transportType: "SHUTTLE" };
const TICKET = { type: "IT", title: "Сломан монитор" };

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: "user-1", email: "user@primakov.school", role, permissions: [] })}`,
});

function createContext() {
  const boarding = new MockBoardingRepository();
  const houses = new MockHouseRepository();
  const requests = withUuidIds(new MockRequestRepository(), "requests");
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(boarding));
  app.use("/api/houses", houseRoutes(houses));
  app.use("/api/requests", requestRoutes(requests));
  app.use(errorHandlerMiddleware);
  return { app, boarding, houses, requests };
}
type Context = ReturnType<typeof createContext>;
type Method = "get" | "post" | "patch";
type Case = [Method, string, Role, object | undefined, (c: Context) => jest.SpyInstance];

const INTERNAL_ERROR = { status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } };

// Даты заявок на выезд — в будущем относительно этих часов (BE-154)
beforeEach(() => freezeTime("2026-12-01T09:00:00Z"));
afterEach(() => jest.useRealTimers());

describe("Сбой хранилища: пансион, Дома, заявки (BE-141)", () => {
  let consoleError: jest.SpyInstance;
  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const cases: Case[] = [
    ["post", "/boarding/check-in", "STUDENT", {}, (c) => jest.spyOn(c.boarding, "checkIn")],
    ["get", "/boarding/my-status", "STUDENT", undefined, (c) => jest.spyOn(c.boarding, "getStudentStatus")],
    ["post", "/boarding/leave-request", "STUDENT", LEAVE, (c) => jest.spyOn(c.boarding, "createLeaveRequest")],
    ["patch", `/boarding/admin/leave-requests/${LEAVE_ID}/status`, "STAFF", { status: "APPROVED" }, (c) => jest.spyOn(c.boarding, "updateLeaveRequestStatus")],
    ["get", "/houses/standings", "STUDENT", undefined, (c) => jest.spyOn(c.houses, "getHouseStandings")],
    ["get", "/houses/standings", "STUDENT", undefined, (c) => jest.spyOn(c.houses, "getRecentTransactions")],
    ["post", "/requests", "STUDENT", TICKET, (c) => jest.spyOn(c.requests, "save")],
    ["get", "/requests", "STUDENT", undefined, (c) => jest.spyOn(c.requests, "getByCreator")],
    ["get", "/requests/assigned", "STAFF", undefined, (c) => jest.spyOn(c.requests, "getByAssignee")],
    ["get", "/requests/active", "STAFF", undefined, (c) => jest.spyOn(c.requests, "getActive")],
    ["get", "/requests/type/it", "STAFF", undefined, (c) => jest.spyOn(c.requests, "getByType")],
    ["patch", `/requests/${REQ_1}/status`, "STAFF", { status: "IN_PROGRESS" }, (c) => jest.spyOn(c.requests, "getById")],
    ["patch", `/requests/${REQ_1}/status`, "STAFF", { status: "IN_PROGRESS" }, (c) => jest.spyOn(c.requests, "update")],
  ];

  it.each(cases)("%s %s: исключение репозитория → 500 без текста", async (method, path, role, body, spyOn) => {
    const context = createContext();
    const cause = new Error(DB_ERROR);
    spyOn(context).mockRejectedValue(cause);

    const res = await request(context.app)[method](`/api${path}`).set(auth(role)).send(body);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR);
    expect(consoleError.mock.calls.flat().map(String).join(" ")).toContain(DB_ERROR);
  });

  it.each(cases.filter(([, path]) => path.startsWith("/requests")))(
    "%s %s: Result.fail репозитория → 500 без текста",
    async (method, path, role, body, spyOn) => {
      const context = createContext();
      spyOn(context).mockResolvedValue(Result.fail(DB_ERROR));

      const res = await request(context.app)[method](`/api${path}`).set(auth(role)).send(body);

      expect(res.status).toBe(500);
      expect(res.body).toEqual(INTERNAL_ERROR);
    }
  );
});
