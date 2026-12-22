/**
 * BE-181: entityId записи о создании — id реально созданной сущности, а не id из тела запроса.
 */
import express from "express";
import request from "supertest";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import type { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const TEACHER_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";
const FOREIGN_ID = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const NEW_USER = { email: "new@primakov.school", firstName: "Пётр", lastName: "Петров", role: "STUDENT" };
const LUNCH = { date: "2026-11-20", mealType: "LUNCH" };

function setup() {
  const teacher = new User(
    TEACHER_ID, Email.create("teacher@primakov.school").value, Password.fromHash(""), "Анна", "Иванова", "TEACHER",
    new Date("2026-01-15T10:00:00Z")
  );
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(new MockStoryRepository(), audit));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository([teacher]),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      announcementRepository: new MockAnnouncementRepository(),
      scheduleRepository: new MockScheduleRepository(),
      canteenMenuRepository: new MockCanteenMenuRepository(),
      auditRepository: audit,
    })
  );
  app.use(errorHandlerMiddleware);

  /** Отправляет запрос и возвращает ответ вместе с последней записью журнала. */
  const send = async (method: "post" | "delete", path: string, body: object, role: Role = "ADMIN") => {
    const token = signToken({
      userId: `${role}-id`, email: `${role}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [],
    });
    const res = await request(app)[method](`/api${path}`).set("Authorization", `Bearer ${token}`).send(body);
    // Аудит пишется после "finish" ответа — даём событию отработать
    await new Promise((resolve) => setImmediate(resolve));
    const [log] = (await audit.getRecent()).value;
    return { res, log };
  };
  return { send };
}

describe("Аудит создания: entityId — id созданной сущности (BE-181)", () => {
  it("POST /admin/users: чужой id в теле не попадает в журнал", async () => {
    const { send } = setup();

    const { res, log } = await send("post", "/admin/users", { ...NEW_USER, id: FOREIGN_ID });

    expect(res.status).toBe(201);
    expect(res.body.data.user.id).not.toBe(FOREIGN_ID);
    expect(log).toMatchObject({ action: "CREATE_USER", entityId: res.body.data.user.id });
    expect(JSON.stringify(log)).not.toMatch(/Петров|new@/);
    expect(JSON.stringify(log)).not.toContain(res.body.data.temporaryPassword);
  });

  it("POST /stories: в журнале id созданной сторис", async () => {
    const { send } = setup();

    const { res, log } = await send("post", "/stories", { title: "Т", description: "О" }, "TEACHER");

    expect(res.status).toBe(201);
    expect(log).toMatchObject({ action: "CREATE_STORY", entityId: res.body.data.id });
  });

  it("объявление, расписание, урок, меню и блюдо: id из ответа сервера", async () => {
    const { send } = setup();
    const create = async (path: string, body: object) => {
      const { res, log } = await send("post", path, body);
      expect(res.status).toBeLessThan(300);
      expect(res.body.data.id).toEqual(expect.any(String));
      expect(res.body.data.id).not.toBe(FOREIGN_ID);
      expect(log.entityId).toBe(res.body.data.id);
      return res.body.data.id as string;
    };

    await create("/admin/announcements", { title: "Т", category: "К", content: "С", id: FOREIGN_ID });
    const scheduleId = await create("/admin/schedules", { groupId: "10A", date: "2026-11-20", id: FOREIGN_ID });
    await create("/admin/schedules/lessons", {
      scheduleId, subject: "Физика", teacherId: TEACHER_ID, startTime: "09:00", endTime: "09:45", roomNumber: "101", id: FOREIGN_ID,
    });
    const menuId = await create("/admin/canteen/menu", LUNCH);
    // Меню на эту дату уже есть: сервер вернул его, а не создал с id из тела
    expect(await create("/admin/canteen/menu", { ...LUNCH, id: FOREIGN_ID })).toBe(menuId);
    await create("/admin/canteen/items", { menuId, name: "Суп", id: FOREIGN_ID });
  });

  it.each<[string, string, object, Role, number]>([
    ["занятый email", "/admin/users", { ...NEW_USER, email: "teacher@primakov.school" }, "ADMIN", 409],
    ["неверное тело учётки", "/admin/users", { email: "bad" }, "ADMIN", 400],
    ["сторис с лишним полем id", "/stories", { title: "Т", description: "О" }, "TEACHER", 400],
    ["неверное меню", "/admin/canteen/menu", { date: "Иванов" }, "ADMIN", 400],
  ])("неудачное создание — entityId пуст: %s", async (_name, path, body, role, status) => {
    const { send } = setup();

    const { res, log } = await send("post", path, { ...body, id: FOREIGN_ID }, role);

    expect(res.status).toBe(status);
    expect(log.action).toMatch(/^FAILED_CREATE_/);
    expect(log.entityId).toBeUndefined();
  });

  it("удаление урока: entityId — id урока из URL, а не расписания и не из тела (BE-218)", async () => {
    const { send } = setup();
    const scheduleId = (await send("post", "/admin/schedules", { groupId: "10A", date: "2026-11-20" })).res.body.data.id;
    const lesson = { scheduleId, subject: "Физика", teacherId: TEACHER_ID, startTime: "09:00", endTime: "09:45", roomNumber: "101" };
    const lessonId = (await send("post", "/admin/schedules/lessons", lesson)).res.body.data.id;

    const { res, log } = await send("delete", `/admin/schedules/${scheduleId}/lessons/${lessonId}`, { id: FOREIGN_ID });

    expect(res.status).toBe(200);
    expect(log).toMatchObject({ action: "DELETE_SCHEDULE", entityId: lessonId });
  });

  it("удаление урока с неверным id урока — entityId пуст", async () => {
    const { send } = setup();

    const { res, log } = await send("delete", `/admin/schedules/${TEACHER_ID}/lessons/abc`, { id: FOREIGN_ID });

    expect(res.status).toBe(400);
    expect(log.entityId).toBeUndefined();
  });
});

describe("Аудит изменения меню через POST /canteen/menu (BE-181)", () => {
  it("изменённое меню и отклонённый перенос на занятое место указывают на существующее меню", async () => {
    const { send } = setup();
    const { res: created } = await send("post", "/admin/canteen/menu", LUNCH);
    const id = created.body.data.id as string;
    await send("post", "/admin/canteen/menu", { ...LUNCH, mealType: "DINNER" });

    const hidden = await send("post", "/admin/canteen/menu", { ...LUNCH, id, isActive: false });
    const conflict = await send("post", "/admin/canteen/menu", { ...LUNCH, mealType: "DINNER", id });

    expect(hidden.res.status).toBe(200);
    expect(hidden.log.entityId).toBe(id);
    expect(conflict.res.status).toBe(409);
    expect(conflict.log).toMatchObject({ action: "FAILED_CREATE_CANTEEN", entityId: id });
  });
});
