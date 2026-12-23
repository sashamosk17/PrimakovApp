import express from "express";
import request from "supertest";
import { healthRoutes } from "../../src/presentation/routes/healthRoutes";

const DB_ERROR = 'password authentication failed for user "primakov" at 10.0.0.5:5432';

describe.each(["/health", "/api/health"])("GET %s (BE-168)", (path) => {
  const appWith = (checkDatabase: () => Promise<unknown>) => {
    const app = express();
    app.use(healthRoutes({ checkDatabase, version: "3.1.4" }));
    return app;
  };

  afterEach(() => jest.restoreAllMocks());

  it("БД доступна — 200 со статусом и версией", async () => {
    const res = await request(appWith(async () => undefined)).get(path);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      uptime: expect.any(Number),
      database: "connected",
      timestamp: expect.any(String),
      version: "3.1.4",
    });
  });

  it("сбой БД — 503 без текста ошибки, причина в серверном логе", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error(DB_ERROR);

    const res = await request(appWith(() => Promise.reject(failure))).get(path);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "degraded", database: "disconnected", timestamp: expect.any(String) });
    expect(res.text).not.toContain("primakov");
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining(DB_ERROR));
  });
});
