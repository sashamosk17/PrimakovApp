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

function createApp() {
  const ratingRepo = new MockRatingRepository();
  const userRepo = new MockUserRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes(userRepo));
  app.use("/api/ratings", ratingRoutes(ratingRepo));
  app.use(errorHandlerMiddleware);
  return app;
}

const authAs = (userId: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN") =>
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
    res.body.data.forEach((r: any) => {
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

    res.body.data.forEach((r: any) => {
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
      .send({ teacherId: "teacher-1", rate: 5 });

    expect(res.status).toBe(401);
  });

  it("201 при валидных данных и JWT токене", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: "teacher-1", rate: 4, comment: "Хорошо" });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("success");
    expect(res.body.data.teacherId).toBe("teacher-1");
    expect(res.body.data.rate).toBe(4);
    expect(res.body.data).not.toHaveProperty("studentId");
    expect(res.body.data).not.toHaveProperty("userId");
  });

  it("ответ содержит переданный комментарий", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: "teacher-1", rate: 3, comment: "Интересные уроки" });

    expect(res.body.data.comment).toBe("Интересные уроки");
  });

  it("ответ содержит createdAt в формате ISO строки", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: "teacher-1", rate: 5 });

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
      .send({ teacherId: "teacher-1" });

    expect(res.status).toBe(400);
  });

  it("оценка без комментария принимается (comment необязателен)", async () => {
    const res = await request(createApp())
      .post("/api/ratings")
      .set("Authorization", `Bearer ${studentToken()}`)
      .send({ teacherId: "teacher-1", rate: 1 });

    expect(res.status).toBe(201);
  });

  it("новая оценка появляется в GET /api/ratings", async () => {
    const app = createApp();
    const teacherId = "teacher-fresh";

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
    const res = await post({ teacherId: "teacher-1", rate });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(fieldsOf(res)).toContain("rate");
  });

  it.each([1, 5])("201 для граничной оценки %s", async (rate) => {
    const res = await post({ teacherId: "teacher-1", rate });

    expect(res.status).toBe(201);
  });

  it("400, если комментарий длиннее 2000 символов", async () => {
    const res = await post({ teacherId: "teacher-1", rate: 5, comment: "а".repeat(2001) });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("comment");
  });

  it("201 для комментария ровно 2000 символов", async () => {
    const res = await post({ teacherId: "teacher-1", rate: 5, comment: "а".repeat(2000) });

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
    const res = await post({ teacherId: "teacher-1", rate: 5, comment: { $ne: "" } });

    expect(res.status).toBe(400);
    expect(fieldsOf(res)).toContain("comment");
  });

  it.each([
    ["userId", { userId: "someone-else" }],
    ["status", { status: "APPROVED" }],
    ["id", { id: "00000000-0000-0000-0000-000000000000" }],
    ["ipHash", { ipHash: "x" }],
  ])("400 на лишнее поле %s (mass assignment)", async (_field, extra) => {
    const res = await post({ teacherId: "teacher-1", rate: 5, ...extra });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("невалидное тело не сохраняет оценку", async () => {
    const app = createApp();
    const teacherId = "teacher-invalid";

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
