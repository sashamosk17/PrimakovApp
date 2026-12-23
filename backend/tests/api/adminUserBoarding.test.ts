/**
 * BE-259: признак проживания в пансионе задаёт только администрация и только ученику.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { waitForPendingAudits } from "../../src/presentation/middleware/auditMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const STUDENT_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const TEACHER_ID = "4f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";

const as = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: `${role}@primakov.school`, role, permissions: [] })}`,
});

const makeUser = (id: string, role: Role) =>
  new User(id, Email.create(`${role}.target@primakov.school`).value!, Password.fromHash("x"), "Имя", "Фамилия", role, new Date());

async function createApp() {
  const userRepository = new MockUserRepository([makeUser(STUDENT_ID, "STUDENT"), makeUser(TEACHER_ID, "TEACHER")]);
  const auditRepository = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      auditRepository,
    })
  );
  app.use(errorHandlerMiddleware);
  const isBoarding = async (id: string) => (await userRepository.findById(id)).value!.isBoarding;
  const patch = (id: string, body: object, role: Role = "ADMIN") =>
    request(app).patch(`/api/admin/users/${id}`).set(as(role)).send(body);
  return { app, patch, isBoarding, userRepository, auditRepository };
}

describe("isBoarding в /admin/users (BE-259)", () => {
  it.each(["ADMIN", "SUPERADMIN"] as const)("%s ставит и снимает признак ученику", async (role) => {
    const { patch, isBoarding } = await createApp();

    const on = await patch(STUDENT_ID, { isBoarding: true }, role);
    expect(on.status).toBe(200);
    expect(on.body.data.isBoarding).toBe(true);
    expect(await isBoarding(STUDENT_ID)).toBe(true);

    const off = await patch(STUDENT_ID, { isBoarding: false }, role);
    expect(off.body.data.isBoarding).toBe(false);
    expect(await isBoarding(STUDENT_ID)).toBe(false);
  });

  it.each(["STUDENT", "TEACHER", "STAFF"] as const)("%s → 403, признак не меняется", async (role) => {
    const { patch, isBoarding } = await createApp();

    expect((await patch(STUDENT_ID, { isBoarding: true }, role)).status).toBe(403);
    expect(await isBoarding(STUDENT_ID)).toBe(false);
  });

  it("не ученику признак не ставится → 400", async () => {
    const { patch, isBoarding } = await createApp();

    expect((await patch(TEACHER_ID, { isBoarding: true })).status).toBe(400);
    expect(await isBoarding(TEACHER_ID)).toBe(false);
  });

  it("форма может прислать false для любой роли", async () => {
    const { patch } = await createApp();

    expect((await patch(TEACHER_ID, { isBoarding: false, firstName: "Пётр" })).status).toBe(200);
  });

  it("роль и признак меняются вместе: проверяется новая роль", async () => {
    const { patch, isBoarding } = await createApp();

    expect((await patch(STUDENT_ID, { role: "TEACHER", isBoarding: true })).status).toBe(400);
    expect((await patch(TEACHER_ID, { role: "STUDENT", isBoarding: true })).status).toBe(200);
    expect(await isBoarding(TEACHER_ID)).toBe(true);
  });

  it("при смене роли ученика на другую признак снимается", async () => {
    const { patch, isBoarding } = await createApp();
    await patch(STUDENT_ID, { isBoarding: true });

    expect((await patch(STUDENT_ID, { role: "STAFF" })).status).toBe(200);
    expect(await isBoarding(STUDENT_ID)).toBe(false);
  });

  it("не boolean → 400", async () => {
    const { patch } = await createApp();

    expect((await patch(STUDENT_ID, { isBoarding: "yes" })).status).toBe(400);
  });

  it("новое значение видно в журнале аудита", async () => {
    const { patch, auditRepository } = await createApp();

    await patch(STUDENT_ID, { isBoarding: true });
    await waitForPendingAudits();

    const [entry] = (await auditRepository.getRecent({ limit: 1 })).value!;
    expect(entry.entityId).toBe(STUDENT_ID);
    expect(entry.details).toMatchObject({ changes: { isBoarding: true } });
  });

  it("создание: признак сохраняется у ученика, учителю → 400", async () => {
    const { app, userRepository } = await createApp();
    const create = (role: Role) =>
      request(app)
        .post("/api/admin/users")
        .set(as("ADMIN"))
        .send({ email: `new.${role.toLowerCase()}@primakov.school`, firstName: "А", lastName: "Б", role, isBoarding: true });

    expect((await create("STUDENT")).status).toBe(201);
    expect((await userRepository.findByEmail("new.student@primakov.school")).value!.isBoarding).toBe(true);
    expect((await create("TEACHER")).status).toBe(400);
    expect((await userRepository.findByEmail("new.teacher@primakov.school")).value).toBeNull();
  });

  it("импорт: признак сохраняется, строка учителя с признаком — в errors[]", async () => {
    const { app, userRepository } = await createApp();

    const res = await request(app)
      .post("/api/admin/users/import")
      .set(as("ADMIN"))
      .send({
        users: [
          { email: "imp.s@primakov.school", firstName: "А", lastName: "Б", role: "STUDENT", isBoarding: true },
          { email: "imp.t@primakov.school", firstName: "А", lastName: "Б", role: "TEACHER", isBoarding: true },
        ],
      });

    expect(res.body.data).toMatchObject({ importedCount: 1, failedCount: 1, errors: [{ email: "imp.t@primakov.school" }] });
    expect((await userRepository.findByEmail("imp.s@primakov.school")).value!.isBoarding).toBe(true);
  });
});
