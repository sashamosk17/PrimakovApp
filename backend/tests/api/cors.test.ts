import cors from "cors";
import express from "express";
import request from "supertest";
import { corsConfig } from "../../src/infrastructure/config/cors";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";

const app = express();
app.use(cors(corsConfig));
app.get("/api/ping", (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandlerMiddleware);

const ALLOWED = "https://admin.example.com";
const FORBIDDEN = "https://evil.example.com";
const forbidden = { status: "error", error: { code: "CORS_FORBIDDEN", message: "Not allowed by CORS" } };

describe("CORS: ответы API (BE-223)", () => {
  const originalEnv = { ...process.env };
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    process.env.NODE_ENV = "production";
    process.env.ALLOWED_ORIGINS = ALLOWED;
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it("отвечает 403 на простой запрос с запрещённого Origin", async () => {
    const response = await request(app).get("/api/ping").set("Origin", FORBIDDEN);

    expect(response.status).toBe(403);
    expect(response.body).toEqual(forbidden);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("отвечает 403 на preflight с запрещённого Origin", async () => {
    const response = await request(app)
      .options("/api/ping")
      .set("Origin", FORBIDDEN)
      .set("Access-Control-Request-Method", "PUT");

    expect(response.status).toBe(403);
    expect(response.body).toEqual(forbidden);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("пропускает разрешённый Origin и отдаёт ему заголовок", async () => {
    const response = await request(app).get("/api/ping").set("Origin", ALLOWED);

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED);
  });

  it("отвечает 204 на preflight с разрешённого Origin", async () => {
    const response = await request(app)
      .options("/api/ping")
      .set("Origin", ALLOWED)
      .set("Access-Control-Request-Method", "PUT");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED);
  });

  it("пропускает запрос без Origin", async () => {
    const response = await request(app).get("/api/ping");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
