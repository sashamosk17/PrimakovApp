/**
 * BE-35: явный лимит тела JSON (1 МБ) и понятные ответы на ошибки парсинга тела.
 * BE-85: самое большое допустимое фото профиля помещается в этот лимит.
 */
import request from "supertest";
import express from "express";
import { jsonBodyParser, JSON_BODY_LIMIT } from "../../src/presentation/middleware/jsonBodyParser";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MAX_AVATAR_URL_LENGTH } from "../../src/domain/validation/userSchemas";
import { signToken } from "../../src/shared/utils/jwt";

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

describe("Фото профиля и лимит тела (BE-85)", () => {
  const USER_ID = "user-1";
  const token = signToken({
    userId: USER_ID,
    email: "ivan.petrov@primakov.school",
    role: "STUDENT",
    permissions: [],
  });

  function createProfileApp() {
    const repo = new MockUserRepository();
    const app = express();
    app.use(jsonBodyParser());
    app.use("/api/users", userRoutes(repo, { sessionRepository: repo.sessions }));
    app.use(errorHandlerMiddleware);
    return { app, repo };
  }

  /** Data URL ровно `length` символов. */
  function photoOfLength(length: number): string {
    const prefix = "data:image/jpeg;base64,";
    return prefix + "A".repeat(length - prefix.length);
  }

  const putProfile = (app: express.Express, body: object) =>
    request(app).put("/api/users/me").set("Authorization", `Bearer ${token}`).send(body);

  it("фото предельного размера вместе с остальными полями → 200 и сохраняется", async () => {
    const { app, repo } = createProfileApp();
    // Самый длинный целый base64 (кратен 4) в пределах лимита
    const avatarUrl = photoOfLength(MAX_AVATAR_URL_LENGTH - 1);

    const res = await putProfile(app, {
      firstName: "И".repeat(50),
      lastName: "П".repeat(50),
      phone: "1".repeat(15).padEnd(50, "-"),
      telegram: "t".repeat(100),
      birthDate: "2008-05-01",
      twoFactorEnabled: false,
      avatarUrl,
    });

    expect(res.status).toBe(200);
    expect((await repo.findById(USER_ID)).value!.toJSON().avatarUrl).toBe(avatarUrl);
  });

  it("фото больше предела → 400 от схемы, а не 413 от парсера", async () => {
    const { app } = createProfileApp();

    const res = await putProfile(app, { avatarUrl: photoOfLength(MAX_AVATAR_URL_LENGTH + 3) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
