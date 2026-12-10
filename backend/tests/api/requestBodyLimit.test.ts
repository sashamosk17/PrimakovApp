/**
 * BE-35: явный лимит тела JSON (1 МБ) и понятные ответы на ошибки парсинга тела.
 */
import request from "supertest";
import express from "express";
import { jsonBodyParser, JSON_BODY_LIMIT } from "../../src/presentation/middleware/jsonBodyParser";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";

function createApp() {
  const app = express();
  app.use(jsonBodyParser());
  app.post("/echo", (req, res) => res.status(200).json({ size: JSON.stringify(req.body).length }));
  app.use(errorHandlerMiddleware);
  return app;
}

/** JSON-тело `{"data":"xxx…"}` ровно `bytes` байт. */
function bodyOfBytes(bytes: number): string {
  const overhead = '{"data":""}'.length;
  return JSON.stringify({ data: "x".repeat(bytes - overhead) });
}

const ONE_MB = 1024 * 1024;

describe("Лимит тела JSON (BE-35)", () => {
  it("лимит равен 1mb", () => {
    expect(JSON_BODY_LIMIT).toBe("1mb");
  });

  it("тело больше 100 КБ (старый лимит по умолчанию), но меньше 1 МБ принимается", async () => {
    const res = await request(createApp())
      .post("/echo")
      .set("Content-Type", "application/json")
      .send(bodyOfBytes(500 * 1024));

    expect(res.status).toBe(200);
  });

  it("тело ровно 1 МБ принимается", async () => {
    const res = await request(createApp())
      .post("/echo")
      .set("Content-Type", "application/json")
      .send(bodyOfBytes(ONE_MB));

    expect(res.status).toBe(200);
  });

  it("тело больше 1 МБ → 413 PAYLOAD_TOO_LARGE, а не 500", async () => {
    const res = await request(createApp())
      .post("/echo")
      .set("Content-Type", "application/json")
      .send(bodyOfBytes(ONE_MB + 1));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      status: "error",
      error: { code: "PAYLOAD_TOO_LARGE", message: expect.any(String) },
    });
  });

  it("битый JSON → 400 INVALID_JSON без текста исключения парсера", async () => {
    const res = await request(createApp())
      .post("/echo")
      .set("Content-Type", "application/json")
      .send('{"data": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
    expect(JSON.stringify(res.body)).not.toMatch(/Unexpected|position|SyntaxError/i);
  });
});
