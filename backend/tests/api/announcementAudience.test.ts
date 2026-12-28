/**
 * Аудитория и срок объявлений (BE-275): проверяются на сервере; в панели истёкшее остаётся.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { User } from "../../src/domain/entities/User";
import { Result } from "../../src/shared/Result";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

function user(id: string, role: Role, groupName?: string): User {
  const account = new User(
    id, Email.create(`${id}@primakov.school`).value!, Password.fromHash("$2b$10$hash"),
    "Имя", "Фамилия", role, new Date("2026-09-01T00:00:00Z"),
  );
  account.groupName = groupName;
  return account;
}

function createApp() {
  const announcements = new MockAnnouncementRepository();
  const users = new MockUserRepository([
    user("student-10a", "STUDENT", "10-А"),
    user("student-9b", "STUDENT", "9Б"),
    user("teacher-1", "TEACHER", "10-А"),
    user("admin-1", "ADMIN"),
  ]);
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    announcementRepository: announcements,
  }));
  app.use("/api/announcements", announcementRoutes(announcements, users));
  app.use(errorHandlerMiddleware);
  return { app, announcements };
}

const auth = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});
const admin = auth("admin-1", "ADMIN");
const student10a = auth("student-10a", "STUDENT");
const student9b = auth("student-9b", "STUDENT");
const teacher = auth("teacher-1", "TEACHER");

async function publish(app: express.Express, extra: Record<string, unknown>) {
  return request(app).post("/api/admin/announcements").set(admin)
    .send({ title: "Собрание", category: "NEWS", content: "Текст", ...extra });
}

async function sees(app: express.Express, who: { Authorization: string }, path = ""): Promise<boolean> {
  const res = await request(app).get(`/api/announcements${path}`).set(who);
  expect(res.status).toBe(200);
  return res.body.data.some((a: { title: string }) => a.title === "Собрание");
}

describe("Аудитория объявлений", () => {
  it("без аудитории объявление видят все", async () => {
    const { app } = createApp();
    await publish(app, {});

    for (const who of [student10a, student9b, teacher, admin]) expect(await sees(app, who)).toBe(true);
  });

  it("роли: видят только выбранные", async () => {
    const { app } = createApp();
    await publish(app, { audienceRoles: ["TEACHER"] });

    expect(await sees(app, teacher)).toBe(true);
    expect(await sees(app, student10a)).toBe(false);
    expect(await sees(app, admin)).toBe(false);
  });

  it("классы: только ученики класса, написание класса не важно", async () => {
    const { app } = createApp();
    await publish(app, { audienceClasses: ["10а"] });

    expect(await sees(app, student10a)).toBe(true);
    expect(await sees(app, student9b)).toBe(false);
    expect(await sees(app, teacher)).toBe(false);
  });

  it("роли и классы складываются", async () => {
    const { app } = createApp();
    await publish(app, { audienceRoles: ["TEACHER"], audienceClasses: ["9-Б"] });

    expect(await sees(app, teacher)).toBe(true);
    expect(await sees(app, student9b)).toBe(true);
    expect(await sees(app, student10a)).toBe(false);
  });

  it("фильтр по категории не обходит аудиторию и срок", async () => {
    const { app } = createApp();
    await publish(app, { audienceRoles: ["TEACHER"] });

    expect(await sees(app, student10a, "/category/NEWS")).toBe(false);
    expect(await sees(app, teacher, "/category/NEWS")).toBe(true);
  });

  it("ученик не получает чужую аудиторию в ответе", async () => {
    const { app } = createApp();
    await publish(app, { audienceClasses: ["10-А", "9Б"] });

    const res = await request(app).get("/api/announcements").set(student10a);

    const item = res.body.data.find((a: { title: string }) => a.title === "Собрание");
    expect(item).not.toHaveProperty("audienceClasses");
    expect(item).not.toHaveProperty("audienceRoles");
  });

  it.each([
    { audienceRoles: ["PARENT"] },
    { audienceRoles: "STUDENT" },
    { audienceClasses: ["---"] },
    { audienceClasses: ["x".repeat(51)] },
    { expiresOn: "2999-02-30" },
    { expiresOn: "2000-01-01" },
  ])("400 на неверные значения %j", async (extra) => {
    const { app } = createApp();
    expect((await publish(app, extra)).status).toBe(400);
  });
});

describe("Срок объявлений", () => {
  it("с будущей датой видно, после переноса даты в прошлое — нет", async () => {
    const { app } = createApp();
    const created = await publish(app, { expiresOn: "2999-12-31" });
    expect(await sees(app, student10a)).toBe(true);

    const res = await request(app).put(`/api/admin/announcements/${created.body.data.id}`)
      .set(admin).send({ expiresOn: "2000-01-01" });

    // memory-репозиторий выдаёт не UUID только своим демо-записям, созданные проходят проверку id
    expect(res.status).toBe(200);
    expect(await sees(app, student10a)).toBe(false);
    expect(await sees(app, admin)).toBe(false);
  });

  it("null снимает срок, пустые списки — аудиторию", async () => {
    const { app } = createApp();
    const created = await publish(app, { expiresOn: "2999-12-31", audienceRoles: ["TEACHER"] });
    const id = created.body.data.id;

    await request(app).put(`/api/admin/announcements/${id}`).set(admin)
      .send({ expiresOn: null, audienceRoles: [] });

    const list = await request(app).get("/api/admin/announcements").set(admin);
    const item = list.body.data.find((a: { id: string }) => a.id === id);
    expect(item).toMatchObject({ expiresOn: null, audienceRoles: [], expired: false });
  });

  it("правка текста не меняет аудиторию и срок", async () => {
    const { app } = createApp();
    const created = await publish(app, { expiresOn: "2999-12-31", audienceClasses: ["10-А"] });

    await request(app).put(`/api/admin/announcements/${created.body.data.id}`).set(admin).send({ title: "Собрание" });

    const list = await request(app).get("/api/admin/announcements").set(admin);
    expect(list.body.data.find((a: { id: string }) => a.id === created.body.data.id))
      .toMatchObject({ expiresOn: "2999-12-31", audienceClasses: ["10-А"] });
  });
});

describe("GET /api/admin/announcements", () => {
  it("отдаёт все объявления с аудиторией, пометкой expired и список классов", async () => {
    const { app, announcements } = createApp();
    await announcements.save({
      id: "old-1", title: "Прошедшее", description: "d", content: "c", category: "NEWS",
      date: new Date("2026-01-01T09:00:00Z"), createdAt: new Date("2026-01-01T09:00:00Z"),
      authorId: "admin-1", audienceRoles: ["STAFF"], expiresOn: "2026-01-02",
    });

    const res = await request(app).get("/api/admin/announcements").set(admin);

    expect(res.status).toBe(200);
    expect(res.body.data.find((a: { id: string }) => a.id === "old-1")).toMatchObject({
      expired: true, audienceRoles: ["STAFF"], audienceClasses: [], expiresOn: "2026-01-02",
      publishedAt: "2026-01-01T09:00:00.000Z",
    });
    expect(res.body.classes).toEqual(["9Б", "10-А"]);
  });

  it.each(["STUDENT", "TEACHER", "STAFF"] as const)("403 для роли %s", async (role) => {
    const { app } = createApp();
    const res = await request(app).get("/api/admin/announcements").set(auth("u-1", role));
    expect(res.status).toBe(403);
  });

  it("401 без токена", async () => {
    const { app } = createApp();
    expect((await request(app).get("/api/admin/announcements")).status).toBe(401);
  });
});

describe("Дашборд", () => {
  it("не показывает истёкшее среди недавних объявлений", async () => {
    jest.spyOn(MockAnnouncementRepository.prototype, "getAll").mockImplementationOnce(async function (this: MockAnnouncementRepository) {
      const old = (await this.getById("old-1")).value!;
      return Result.ok([old]);
    });
    const { app, announcements } = createApp();
    await announcements.save({
      id: "old-1", title: "Прошедшее", description: "d", content: "c", category: "NEWS",
      date: new Date(), createdAt: new Date(), authorId: "admin-1", expiresOn: "2000-01-01",
    });

    const res = await request(app).get("/api/admin/dashboard").set(admin);

    expect(res.status).toBe(200);
    expect(res.body.data.recentAnnouncements.map((a: { id: string }) => a.id)).not.toContain("old-1");
  });
});
