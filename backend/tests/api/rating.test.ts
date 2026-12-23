/**
 * API тесты для /api/ratings.
 * GET и POST требуют JWT; читать отзывы могут только ADMIN и SUPERADMIN.
 * Автор оценки (studentId) не раскрывается никому — до FB-01 (docs/features.md §3.5).
 */
import request from "supertest";
import express from "express";
import { ratingRoutes } from "../../src/presentation/routes/ratingRoutes";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { MockRatingRepository } from "../../src/infrastructure/database/mock/MockRatingRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";

const TEACHER_ID = "d820f4b1-8b83-4929-a1b7-a3cfcf5c09e3";
const STUDENT_ID = "7b0f3a52-1c9d-4f0e-9a44-2f6d1f0c8a11";
const BLOCKED_TEACHER_ID = "3c1e9b7a-5d24-4f86-8b0e-6a7d2c9f4e15";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

const makeUser = (id: string, role: "STUDENT" | "TEACHER"): User =>
  new User(
    id,
    Email.create(`${role.toLowerCase()}.be56@primakov.school`).value,
    Password.fromHash("$2b$10$BenjCmTrTxk9FR3bCsS.SO4JT5b4Gqb.7IPTJXt793XWevjoa3tnC"),
    "Тест",
    "Тестов",
    role,
    new Date("2024-01-01"),
  );

afterEach(() => jest.restoreAllMocks());

function createApp(userRepo = new MockUserRepository(), ratingRepo = new MockRatingRepository()) {
  void userRepo.save(makeUser(TEACHER_ID, "TEACHER"));
  void userRepo.save(makeUser(STUDENT_ID, "STUDENT"));
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes(userRepo, userRepo.sessions));
  app.use("/api/ratings", ratingRoutes(ratingRepo, userRepo));
  app.use(errorHandlerMiddleware);
  return app;
}

const authAs = (userId: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN" | "STAFF") =>
  `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`;

function studentToken(): string {
  return signToken({ userId: "user-1", email: "ivan.petrov@primakov.school", role: "STUDENT", permissions: ["rating:create"] });
}

// ───────────────────────────────────────────
// GET /api/ratings
// ───────────────────────────────────────────
describe("GET /api/ratings", () => {
  it("401 без токена", async () => {
    const res = await request(createApp()).get("/api/ratings").query({ teacherId: "teacher-1" });
    expect(res.status).toBe(401);
  });

  it.each([
    ["user-1", "STUDENT"],
    ["teacher-1", "TEACHER"],
    ["teacher-2", "TEACHER"],
  ] as const)("403 и никаких отзывов для %s (%s)", async (userId, role) => {
    const res = await request(createApp())
      .get("/api/ratings")
      .set("Authorization", authAs(userId, role))
      .query({ teacherId: "teacher-1" });

    expect(res.status).toBe(403);
    expect(res.body).not.toHaveProperty("data");
  });

  it.each([
    ["admin-1", "ADMIN"],
    ["root-1", "SUPERADMIN"],
  ] as const)("200 для %s (%s), автор оценки скрыт", async (userId, role) => {
    const res = await request(createApp())
      .get("/api/ratings")
      .set("Authorization", authAs(userId, role))
      .query({ teacherId: "teacher-1" });

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    res.body.data.forEach((r: Record<string, unknown>) => {
      expect(r).not.toHaveProperty("studentId");
      expect(r).not.toHaveProperty("userId");
    });
  });

  it("200 и массив оценок для существующего учителя", async () => {
    const res = await request(createApp())
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId: "teacher-1" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it("у каждой оценки есть teacherId и rate", async () => {
    const res = await request(createApp())
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId: "teacher-1" });

    res.body.data.forEach((r: Record<string, unknown>) => {
      expect(r.teacherId).toBe("teacher-1");
      expect(typeof r.rate).toBe("number");
    });
  });

  it("200 и пустой массив для учителя без оценок", async () => {
    const res = await request(createApp())
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId: "teacher-without-ratings" });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it("400 если teacherId не передан", async () => {
    const res = await request(createApp()).get("/api/ratings").set("Authorization", authAs("admin-1", "ADMIN"));

    expect(res.status).toBe(400);
    expect(res.body.status).toBe("error");
    expect(res.body.error.message).toBe("teacherId is required");
  });
});

// ───────────────────────────────────────────
// POST /api/ratings (требует JWT)
// ───────────────────────────────────────────
describe("POST /api/ratings", () => {
  it("401 если токен не передан", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .send({ teacherId: TEACHER_ID, rate: 5 });

    expect(res.status).toBe(401);
  });

  it("201 при валидных данных и JWT токене", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 4, comment: "Хорошо" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("success");
    expect(res.body.data.teacherId).toBe(TEACHER_ID);
    expect(res.body.data.rate).toBe(4);
    expect(res.body.data).not.toHaveProperty("studentId");
    expect(res.body.data).not.toHaveProperty("userId");
  });

  it("ответ содержит переданный комментарий", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 3, comment: "Интересные уроки" });

    expect(res.body.data.comment).toBe("Интересные уроки");
  });

  it("ответ содержит createdAt в формате ISO строки", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 5 });

    expect(typeof res.body.data.createdAt).toBe("string");
    expect(() => new Date(res.body.data.createdAt)).not.toThrow();
  });

  it("400 если teacherId не передан", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ rate: 5 });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("teacherId");
  });

  it("400 если rate не передан", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID });

    expect(res.status).toBe(400);
  });

  it("оценка без комментария принимается (comment необязателен)", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 1 });

    expect(res.status).toBe(201);
  });

  it("повторная оценка возвращает id и createdAt сохранённой, а не новые (BE-163)", async () => {
    const app = createApp();
    const send = (body: object) =>
      request(app).post("/api/ratings").set("Authorization", `Bearer ${studentToken()}`).send({ teacherId: TEACHER_ID, ...body });

    const first = await send({ rate: 2, comment: "Сначала" });
    await new Promise((resolve) => setTimeout(resolve, 5)); // createdAt берётся из new Date()
    const second = await send({ rate: 5, comment: "Передумал" });
    const list = await request(app)
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId: TEACHER_ID });

    expect(second.status).toBe(201);
    expect(second.body.data).toEqual({ ...first.body.data, rate: 5, comment: "Передумал" });
    expect(list.body.data).toEqual([second.body.data]);
  });

  it("новая оценка появляется в GET /api/ratings", async () => {
    const app = createApp();
    const teacherId = TEACHER_ID;

    await request(app)
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId, rate: 5, comment: "Отлично!" });

    const getRes = await request(app)
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId });

    expect(getRes.body.data.length).toBe(1);
    expect(getRes.body.data[0].rate).toBe(5);
  });
});

// ───────────────────────────────────────────
// POST /api/ratings — валидация тела (BE-25)
// ───────────────────────────────────────────
function fieldsOf(res: request.Response): string[] {
  return (res.body.error?.details ?? []).map((d: { field: string }) => d.field);
}

describe("POST /api/ratings — валидация тела", () => {
  const post = (body: unknown) =>
    request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send(body as object);

  it.each([
    ["0", 0],
    ["6", 6],
    ["-1", -1],
    ["дробная 4.5", 4.5],
    ["строка", "5"],
    ["null", null],
  ])("400 VALIDATION_ERROR, если rate = %s", async (_label, rate) => {
    const res = await post({ teacherId: TEACHER_ID, rate });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(fieldsOf(res)).toContain("rate");
  });

  it.each([1, 5])("201 для граничной оценки %s", async (rate) => {
    const res = await post({ teacherId: TEACHER_ID, rate });

    expect(res.status).toBe(201);
  });

  it("400, если комментарий длиннее 2000 символов", async () => {
    const res = await post({ teacherId: TEACHER_ID, rate: 5, comment: "а".repeat(2001) });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("comment");
  });

  it("201 для комментария ровно 2000 символов", async () => {
    const res = await post({ teacherId: TEACHER_ID, rate: 5, comment: "а".repeat(2000) });

    expect(res.status).toBe(201);
  });

  it("400, если teacherId длиннее 100 символов", async () => {
    const res = await post({ teacherId: "t".repeat(101), rate: 5 });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("teacherId");
  });

  it.each([["пустая строка", ""], ["пробелы", "   "], ["число", 42]])(
    "400, если teacherId — %s",
    async (_label, teacherId) => {
      const res = await post({ teacherId, rate: 5 });

      expect(res.status).toBe(400);
      expect(fieldsOf(res)).toContain("teacherId");
    }
  );

  it("400, если comment не строка", async () => {
    const res = await post({ teacherId: TEACHER_ID, rate: 5, comment: { $ne: "" } });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("comment");
  });

  it.each([
    ["userId", { userId: "someone-else" }],
    ["status", { status: "APPROVED" }],
    ["id", { id: "00000000-0000-0000-0000-000000000000" }],
    ["ipHash", { ipHash: "x" }],
  ])("400 на лишнее поле %s (mass assignment)", async (_field, extra) => {
    const res = await post({ teacherId: TEACHER_ID, rate: 5, ...extra });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("невалидное тело не сохраняет оценку", async () => {
    const app = createApp();
    const teacherId = TEACHER_ID;

    await request(app)
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId, rate: 9, comment: "x" });

    const getRes = await request(app)
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId });

    expect(getRes.body.data).toEqual([]);
  });
});

// ───────────────────────────────────────────
// POST /api/ratings — кто и о ком (BE-56)
// ───────────────────────────────────────────
describe("POST /api/ratings — кто и о ком", () => {
  const publishedFor = async (app: express.Express, teacherId: string) => {
    const res = await request(app)
      .get("/api/ratings")
      .set("Authorization", authAs("admin-1", "ADMIN"))
      .query({ teacherId });
    return res.body.data;
  };

  it.each(["TEACHER", "ADMIN", "SUPERADMIN", "STAFF"] as const)(
    "403 для %s, отзыв не сохраняется",
    async (role) => {
      const app = createApp();

      const res = await request(app)
        .post("/api/ratings")
        .set("Authorization", authAs("someone", role))
        .send({ teacherId: TEACHER_ID, rate: 5 });

      expect(res.status).toBe(403);
      expect(await publishedFor(app, TEACHER_ID)).toEqual([]);
    },
  );

  it("403 для не-ученика раньше валидации тела", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", authAs("teacher-1", "TEACHER"))
      .send({ rate: 99 });

    expect(res.status).toBe(403);
  });

  it.each([
    ["несуществующий id", UNKNOWN_ID],
    ["id ученика", STUDENT_ID],
  ])("404, если teacherId — %s; отзыв не сохраняется", async (_label, teacherId) => {
    const app = createApp();

    const res = await request(app)
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId, rate: 5 });

    expect(res.status).toBe(404);
    expect(await publishedFor(app, teacherId)).toEqual([]);
  });

  it.each([
    ["не UUID", "teacher-1"],
    ["UUID с пробелами", ` ${TEACHER_ID} `],
  ])("400, если teacherId — %s", async (_label, teacherId) => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId, rate: 5 });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("teacherId");
  });

  it("404, если учитель заблокирован; отзыв не сохраняется (BE-118)", async () => {
    const blocked = makeUser(BLOCKED_TEACHER_ID, "TEACHER");
    blocked.isActive = false;
    const userRepo = new MockUserRepository();
    await userRepo.save(blocked);
    const app = createApp(userRepo);

    const res = await request(app)
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: BLOCKED_TEACHER_ID, rate: 5 });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(await publishedFor(app, BLOCKED_TEACHER_ID)).toEqual([]);
  });

  it("500 без текста ошибки репозитория, если отзыв не сохранился (BE-118)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const ratingRepo = new MockRatingRepository();
    jest.spyOn(ratingRepo, "save").mockResolvedValue(Result.fail("connection refused"));

    const res = await request(createApp(undefined, ratingRepo))
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 5 });

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
  });

  it("500 без текста ошибки БД, если учителя не удалось проверить", async () => {
    const userRepo = new MockUserRepository();
    jest.spyOn(userRepo, "findById").mockResolvedValue(Result.fail("connection refused"));
    const app = createApp(userRepo);

    const res = await request(app)
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: TEACHER_ID, rate: 5 });

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
    expect(await publishedFor(app, TEACHER_ID)).toEqual([]);
  });
});
