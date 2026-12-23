/**
 * BE-80: сбой БД при чтении реестра и заявок на выезд — 500 без текста ошибки БД,
 * причина остаётся в серверном логе.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const DB_ERROR = new Error('relation "weekend_leave_requests" does not exist');

const staffAuth = {
  Authorization: `Bearer ${signToken({
    userId: "44444444-4444-4444-8444-444444444444",
    email: "staff@primakov.school",
    role: "STAFF",
    permissions: [],
  })}`,
};

function createApp(repo: MockBoardingRepository) {
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo));
  app.use(errorHandlerMiddleware);
  return app;
}

describe("Сбой БД при чтении данных пансиона (BE-80)", () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["/api/boarding/admin/roster", "getBoardingRoster"],
    ["/api/boarding/admin/leave-requests", "getLeaveRequests"],
  ] as const)("GET %s → 500 без текста ошибки БД", async (path, method) => {
    const repo = new MockBoardingRepository();
    jest.spyOn(repo, method).mockRejectedValue(DB_ERROR);

    const res = await request(createApp(repo)).get(path).set(staffAuth);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      status: "error",
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), expect.stringContaining(DB_ERROR.message));
  });
});
