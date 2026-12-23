/**
 * BE-172: занятый email при импорте даёт в errors[] тот же текст, что и одиночное создание (409).
 */
import express from "express";
import request from "supertest";
import { User } from "../../src/domain/entities/User";
import { USER_EMAIL_TAKEN } from "../../src/domain/repositories/IUserRepository";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const TAKEN = "taken@primakov.school";
const rowOf = (email: string) => ({ email, firstName: "Пётр", lastName: "Петров", role: "STUDENT" });

function setup() {
  const existing = new User(
    "existing-1", Email.create(TAKEN).value, Password.fromHash(""), "Иван", "Иванов", "STUDENT", new Date("2026-01-15T10:00:00Z")
  );
  const users = new MockUserRepository([existing]);
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: users,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
    })
  );
  app.use(errorHandlerMiddleware);
  const token = signToken({
    userId: "admin-1",
    email: "admin@primakov.school",
    role: "ADMIN",
    permissions: ROLE_PERMISSIONS.ADMIN || [],
  });
  const post = (path: string, body: object) =>
    request(app).post(`/api/admin${path}`).set("Authorization", `Bearer ${token}`).send(body);
  return { users, post };
}

describe("POST /api/admin/users/import: занятый email (BE-172)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["тот же регистр", TAKEN],
    ["другой регистр", "Taken@Primakov.School"],
  ])("%s: строка в errors[], остальные учётки созданы", async (_name, email) => {
    const { post } = setup();

    const res = await post("/users/import", { users: [rowOf(email), rowOf("free@primakov.school")] });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ importedCount: 1, failedCount: 1, errors: [{ email, error: USER_EMAIL_TAKEN }] });
  });

  it("email мягко удалённой учётки занят и при импорте, и при одиночном создании", async () => {
    const { users, post } = setup();
    await users.delete("existing-1");

    const imported = await post("/users/import", { users: [rowOf(TAKEN)] });
    const created = await post("/users", rowOf(TAKEN));

    expect(imported.body.data).toMatchObject({ importedCount: 0, errors: [{ email: TAKEN, error: USER_EMAIL_TAKEN }] });
    expect(created.status).toBe(409);
    expect(created.body.error.message).toBe(USER_EMAIL_TAKEN);
  });

  it("гонка: email заняли между проверкой и записью", async () => {
    const { users, post } = setup();
    jest.spyOn(users, "findByEmail").mockResolvedValue(Result.ok(null));

    const res = await post("/users/import", { users: [rowOf(TAKEN)] });

    expect(res.body.data).toMatchObject({ importedCount: 0, errors: [{ email: TAKEN, error: USER_EMAIL_TAKEN }] });
  });
});
