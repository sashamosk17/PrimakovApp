/**
 * BE-84: сбой БД при начислении баллов — 500 без текста ошибки БД,
 * причина остаётся в серверном логе.
 */
import request from "supertest";
import express from "express";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const DB_ERROR = new Error('insert or update on table "house_point_transactions" violates foreign key constraint');

const teacherAuth = {
  Authorization: `Bearer ${signToken({
    userId: "22222222-2222-4222-8222-222222222222",
    email: "teacher@primakov.school",
    role: "TEACHER",
    permissions: [],
  })}`,
};

function createApp(repo: MockHouseRepository) {
  const app = express();
  app.use(express.json());
  app.use("/api/houses", houseRoutes(repo));
  app.use(errorHandlerMiddleware);
  return app;
}

describe("Сбой БД при начислении баллов Дому (BE-84)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("POST /api/houses/award → 500 без текста ошибки БД, причина в логе", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = new MockHouseRepository();
    jest.spyOn(repo, "addPoints").mockRejectedValue(DB_ERROR);

    const res = await request(createApp(repo))
      .post("/api/houses/award")
      .set(teacherAuth)
      .send({ house: "NORTH", points: 20, category: "ACADEMIC", reason: "Отличный доклад" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      status: "error",
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), expect.stringContaining(DB_ERROR.message));
  });
});
