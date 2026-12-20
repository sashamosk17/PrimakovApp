/**
 * C1: защита от эскалации привилегий в управлении пользователями.
 * Учётки ADMIN и SUPERADMIN создаёт, повышает, блокирует и удаляет только SUPERADMIN.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const STUDENT_ID = "4a6c8e0f-1b2d-4c3e-8f5a-6b7c8d9e0f1a";
const ADMIN_ID = "6d9f1b3c-5e7a-4b8d-9c0e-2f4a6b8c0d1e";

async function createApp() {
  const userRepo = new MockUserRepository();
  await userRepo.save(
    new User(STUDENT_ID, Email.create("target.student@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STUDENT", new Date())
  );
  await userRepo.save(
    new User(ADMIN_ID, Email.create("acting.admin@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "ADMIN", new Date())
  );
  await userRepo.save(
    new User("5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f", Email.create("admin2@primakov.school").value!, Password.fromHash("x"), "Второй", "Админ", "ADMIN", new Date())
  );
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  }));
  app.use(errorHandlerMiddleware);
  return { app, userRepo };
}

const as = (role: Role, userId = role === "SUPERADMIN" ? "root-1" : ADMIN_ID) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});
const newUser = (role: Role, email = `new.${role.toLowerCase()}@primakov.school`) => ({
  email, firstName: "Имя", lastName: "Фамилия", role,
});

describe("POST /api/admin/users — роли создаваемой учётки", () => {
  it.each(["STUDENT", "TEACHER", "STAFF"] as const)("ADMIN создаёт %s", async (role) => {
    const { app, userRepo } = await createApp();
    const res = await request(app).post("/api/admin/users").set(as("ADMIN")).send(newUser(role));
    expect(res.status).toBe(201);
    expect((await userRepo.findByEmail(newUser(role).email)).value?.role).toBe(role);
  });

  it.each(["ADMIN", "SUPERADMIN"] as const)("403: ADMIN не может создать %s", async (role) => {
    const { app, userRepo } = await createApp();
    const res = await request(app).post("/api/admin/users").set(as("ADMIN")).send(newUser(role));

    expect(res.status).toBe(403);
    expect((await userRepo.findByEmail(newUser(role).email)).value).toBeFalsy();
  });

  it("SUPERADMIN создаёт ADMIN", async () => {
    const { app } = await createApp();
    const res = await request(app).post("/api/admin/users").set(as("SUPERADMIN")).send(newUser("ADMIN"));
    expect(res.status).toBe(201);
  });
});

describe("Изменение существующих учёток", () => {
  it("403: ADMIN не может повысить ученика до SUPERADMIN", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${STUDENT_ID}`).set(as("ADMIN")).send({ role: "SUPERADMIN" });

    expect(res.status).toBe(403);
    expect((await userRepo.findById(STUDENT_ID)).value?.role).toBe("STUDENT");
  });

  it("ADMIN может перевести ученика в учителя", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${STUDENT_ID}`).set(as("ADMIN")).send({ role: "TEACHER" });

    expect(res.status).toBe(200);
    expect((await userRepo.findById(STUDENT_ID)).value?.role).toBe("TEACHER");
  });

  it("ADMIN может перевести ученика в сотрудника (STAFF)", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${STUDENT_ID}`).set(as("ADMIN")).send({ role: "STAFF" });

    expect(res.status).toBe(200);
    expect((await userRepo.findById(STUDENT_ID)).value?.role).toBe("STAFF");
  });

  it("403: ADMIN не может менять данные другого администратора", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch("/api/admin/users/5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f").set(as("ADMIN")).send({ firstName: "Взлом", newPassword: "Hacked12345" });

    expect(res.status).toBe(403);
    expect((await userRepo.findById("5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f")).value?.firstName).toBe("Второй");
  });

  it("ADMIN может менять собственное имя, но не собственную роль", async () => {
    const { app } = await createApp();
    const rename = await request(app).patch(`/api/admin/users/${ADMIN_ID}`).set(as("ADMIN")).send({ firstName: "Новое" });
    const promote = await request(app).patch(`/api/admin/users/${ADMIN_ID}`).set(as("ADMIN")).send({ role: "SUPERADMIN" });

    expect(rename.status).toBe(200);
    expect(promote.status).toBe(403);
  });

  it("403: ADMIN не может заблокировать другого администратора", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch("/api/admin/users/5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f/status").set(as("ADMIN")).send({ isActive: false });

    expect(res.status).toBe(403);
    expect((await userRepo.findById("5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f")).value?.isActive).toBe(true);
  });

  it("403: ADMIN не может удалить другого администратора, SUPERADMIN — может", async () => {
    const { app, userRepo } = await createApp();
    const denied = await request(app).delete("/api/admin/users/5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f").set(as("ADMIN"));
    expect(denied.status).toBe(403);
    expect((await userRepo.findById("5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f")).value).toBeTruthy();

    const allowed = await request(app).delete("/api/admin/users/5d0b7c1e-2f4a-4b6c-8d9e-0a1b2c3d4e5f").set(as("SUPERADMIN"));
    expect(allowed.status).toBeLessThan(300);
  });
});

describe("POST /api/admin/users/import — роли в CSV", () => {
  it("ADMIN: строки с привилегированными ролями отклоняются, остальные импортируются", async () => {
    const { app, userRepo } = await createApp();
    const res = await request(app)
      .post("/api/admin/users/import")
      .set(as("ADMIN"))
      .send({ users: [newUser("STUDENT", "csv.student@primakov.school"), newUser("SUPERADMIN", "csv.root@primakov.school")] });

    expect(res.status).toBe(200);
    expect((await userRepo.findByEmail("csv.student@primakov.school")).value).toBeTruthy();
    expect((await userRepo.findByEmail("csv.root@primakov.school")).value).toBeFalsy();
  });
});

describe("BE-23: STAFF не получает доступа к управлению пользователями", () => {
  it.each([
    ["get", "/api/admin/users"],
    ["post", "/api/admin/users"],
    ["patch", `/api/admin/users/${STUDENT_ID}`],
    ["patch", `/api/admin/users/${STUDENT_ID}/status`],
    ["post", `/api/admin/users/${STUDENT_ID}/reset-password`],
    ["delete", `/api/admin/users/${STUDENT_ID}`],
  ] as const)("403: STAFF на %s %s", async (method, url) => {
    const { app, userRepo } = await createApp();
    const res = await request(app)[method](url).set(as("STAFF", "staff-1")).send(newUser("STAFF"));

    expect(res.status).toBe(403);
    expect((await userRepo.findById(STUDENT_ID)).value?.role).toBe("STUDENT");
  });
});
