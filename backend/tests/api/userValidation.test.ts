import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { avatarUrl as photo } from "../helpers/avatars";
import { signToken } from "../../src/shared/utils/jwt";

const USER_ID = "user-1";

function createApp() {
  const repo = new MockUserRepository();
  const notifRepo = new MockNotificationPreferencesRepository();
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/users", userRoutes(repo, { sessionRepository: repo.sessions, notificationRepository: notifRepo }));
  app.use(errorHandlerMiddleware);
  return { app, repo, notifRepo };
}

const token = signToken({
  userId: USER_ID,
  email: "ivan.petrov@primakov.school",
  role: "STUDENT",
  permissions: [],
});

const putProfile = (app: express.Express, body: unknown) =>
  request(app).put("/api/users/me").set("Authorization", `Bearer ${token}`).send(body as object);

const putNotifications = (app: express.Express, body: unknown) =>
  request(app).put("/api/users/me/notifications").set("Authorization", `Bearer ${token}`).send(body as object);

async function loadUser(repo: MockUserRepository) {
  const result = await repo.findById(USER_ID);
  return result.value!.toJSON();
}

describe("PUT /api/users/me — mass assignment", () => {
  it.each([
    ["role", { firstName: "Иван", role: "ADMIN" }],
    ["email", { firstName: "Иван", email: "evil@example.com" }],
    ["id", { firstName: "Иван", id: "user-2" }],
    ["status", { firstName: "Иван", status: "ACTIVE" }],
    ["passwordHash", { firstName: "Иван", passwordHash: "x" }],
    ["house", { house: "NORTH" }],
    ["isBoarding", { isBoarding: true }],
    ["roomNumber", { roomNumber: "101" }],
  ])("лишнее поле %s → 400, профиль не меняется", async (_field, body) => {
    const { app, repo } = createApp();
    const before = await loadUser(repo);

    const res = await putProfile(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await loadUser(repo)).toEqual(before);
  });

  it("только role в теле → 400 VALIDATION_ERROR, роль STUDENT не повышается", async () => {
    const { app, repo } = createApp();

    const res = await putProfile(app, { role: "ADMIN" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect((await loadUser(repo)).role).toBe("STUDENT");
  });
});

describe("PUT /api/users/me — типы и длины", () => {
  it.each([
    ["firstName длиннее 50", { firstName: "а".repeat(51) }],
    ["lastName длиннее 50", { lastName: "б".repeat(51) }],
    ["firstName не строка", { firstName: 123 }],
    ["firstName из пробелов", { firstName: "   " }],
    ["phone длиннее 50 (VARCHAR(50))", { phone: "1".repeat(51) }],
    ["telegram длиннее 100 (VARCHAR(100))", { telegram: "@" + "t".repeat(100) }],
    ["birthDate не дата", { birthDate: "вчера" }],
    ["birthDate несуществующая", { birthDate: "2010-02-30" }],
    ["birthDate в другом формате", { birthDate: "14.03.2010" }],
    ["birthDate с годом 0000 (Postgres отверг бы → 500)", { birthDate: "0000-01-01" }],
    ["birthDate раньше 1900", { birthDate: "1899-12-31" }],
    ["twoFactorEnabled не boolean", { twoFactorEnabled: "true" }],
    ["avatarUrl больше 200000", { avatarUrl: "data:image/jpeg;base64,".padEnd(200_003, "A") }],
    ["avatarUrl не строка", { avatarUrl: 42 }],
  ])("%s → 400 и ничего не сохраняется", async (_case, body) => {
    const { app, repo } = createApp();
    const before = await loadUser(repo);

    const res = await putProfile(app, body);

    expect(res.status).toBe(400);
    expect(await loadUser(repo)).toEqual(before);
  });

  it("массив вместо объекта → 400", async () => {
    const { app } = createApp();
    const res = await putProfile(app, [{ firstName: "Иван" }]);
    expect(res.status).toBe(400);
  });

  it("граничные длины проходят: имя 50, телефон 50 (15 цифр), telegram 100", async () => {
    const { app } = createApp();
    const body = {
      firstName: "а".repeat(50),
      lastName: "б".repeat(50),
      phone: "+" + "1".repeat(14) + "-".repeat(34) + "1",
      telegram: "@" + "t".repeat(99),
    };

    const res = await putProfile(app, body);

    expect(res.status).toBe(200);
    expect(res.body.data.firstName).toBe(body.firstName);
    expect(res.body.data.lastName).toBe(body.lastName);
    expect(res.body.data.phone).toBe(body.phone);
    expect(res.body.data.telegram).toBe(body.telegram);
  });

  it("полное тело как в Flutter (edit_profile_screen) → 200", async () => {
    const { app } = createApp();
    const res = await putProfile(app, {
      firstName: "Иван",
      lastName: "Петров",
      birthDate: "2010-03-14",
      phone: "+7 (916) 234-56-01",
      telegram: "@ivan",
    });

    expect(res.status).toBe(200);
    expect(res.body.data.birthDate).toBe("2010-03-14");
  });

  it.each([
    ["phone: буквы", { phone: "позвони мне" }],
    ["phone: буквы после номера", { phone: "+7 916 234-56-01 доб" }],
    ["phone: меньше 7 цифр", { phone: "123456" }],
    ["phone: больше 15 цифр (E.164)", { phone: "1".repeat(16) }],
    ["phone: плюс в середине", { phone: "7+9162345601" }],
    ["phone: перенос строки внутри", { phone: "+7916\n2345601" }],
    ["phone: только знаки", { phone: "+() - () -" }],
    ["telegram: ссылка", { telegram: "https://t.me/ivan" }],
    ["telegram: путь и параметры", { telegram: "@ivan/../x?start=1" }],
    ["telegram: пробел внутри", { telegram: "@ivan petrov" }],
    ["telegram: кириллица", { telegram: "@иван" }],
    ["telegram: только @", { telegram: "@" }],
    ["telegram: две @", { telegram: "@@ivan" }],
    ["telegram: начинается с + (ссылка-приглашение)", { telegram: "+AbCdEf" }],
  ])("%s → 400, профиль не меняется", async (_case, body) => {
    const { app, repo } = createApp();
    const before = await loadUser(repo);

    const res = await putProfile(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe(Object.keys(body)[0]);
    expect(await loadUser(repo)).toEqual(before);
  });

  it.each([
    ["phone", "+7 (916) 234-56-01", "+7 (916) 234-56-01"],
    ["phone", "89162345601", "89162345601"],
    ["phone", "  +372 5123 4567 ", "+372 5123 4567"],
    ["telegram", "@elena_sokolova_math", "@elena_sokolova_math"],
    ["telegram", " ivan_petrov ", "ivan_petrov"],
    // Ник из email подставляют установленные APK и миграции 025/029
    ["telegram", "@ivan.petrov", "@ivan.petrov"],
    ["telegram", "@anna-maria+school", "@anna-maria+school"],
  ])("%s = %p → 200 и сохраняется", async (field, value, saved) => {
    const { app } = createApp();

    const res = await putProfile(app, { [field]: value });

    expect(res.status).toBe(200);
    expect(res.body.data[field]).toBe(saved);
  });

  it.each([
    ["birthDate", ""],
    ["birthDate", null],
    ["phone", ""],
    ["phone", "   "],
    ["phone", null],
    ["telegram", ""],
    ["telegram", "   "],
    ["telegram", null],
  ])("%s: %p очищает только это поле", async (field, value) => {
    const { app, repo } = createApp();
    const contacts = { birthDate: "2010-03-14", phone: "+7 (916) 234-56-01", telegram: "@ivan" };
    await putProfile(app, contacts);

    const res = await putProfile(app, { [field]: value });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ...contacts, [field]: null });
    expect(await loadUser(repo)).toMatchObject({ ...contacts, [field]: null });
  });

  it.each([
    ['"" (удаление фото во Flutter)', ""],
    ["null", null],
  ])("avatarUrl %s удаляет сохранённое фото", async (_case, avatarUrl) => {
    const { app } = createApp();
    await putProfile(app, { avatarUrl: photo("png") });

    const res = await putProfile(app, { avatarUrl });

    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl || null).toBeNull();
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["javascript: в другом регистре", "JavaScript:alert(1)"],
    ["javascript: после пробела", " javascript:alert(1)"],
    ["https на второй строке", "javascript:alert(1)\nhttps://example.com/a.png"],
    ["file:", "file:///etc/passwd"],
    ["ftp:", "ftp://example.com/a.png"],
    ["blob:", "blob:https://example.com/1"],
    ["data: не картинка", "data:text/html,<script>alert(1)</script>"],
    ["data:image без подтипа", "data:image/,AAAA"],
    ["ссылка без схемы", "example.com/a.png"],
    ["ссылка без протокола", "//example.com/a.png"],
    // Чужой сервер узнал бы IP и время каждого, кто открыл профиль (BE-184)
    ["https", "https://images.unsplash.com/photo-1?w=400"],
    ["http", "http://example.com/a.png"],
    ["ссылка внутри data URL", "data:image/png;base64,https://example.com/a.png"],
    ["data:image/svg+xml", "data:image/svg+xml,%3Csvg/%3E"],
    ["data:image/svg+xml base64", "data:image/svg+xml;base64,PHN2Zy8+"],
    ["data:image не в base64", "data:image/png,AAAA"],
    ["data:image с параметром", "data:image/png;charset=utf-8;base64,AAAA"],
    ["data:image без содержимого", "data:image/png;base64,"],
    ["base64 с лишними знаками", "data:image/png;base64,AA*A"],
    ["base64 с переносом строки", "data:image/png;base64,AAAA\n"],
    ["base64 неполной длины", "data:image/png;base64,AAAAA"],
    ["только пробелы", "   "],
    ["png без размеров", "data:image/png;base64,iVBORw0KGgo="],
    ["jpeg под видом png", photo("jpeg").replace("jpeg", "png")],
    ["слишком большие стороны", photo("png", 50_000, 50_000)],
  ])("avatarUrl: %s → 400 и фото не меняется", async (_case, avatarUrl) => {
    const { app, repo } = createApp();
    const before = await loadUser(repo);

    const res = await putProfile(app, { avatarUrl });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await loadUser(repo)).toEqual(before);
  });

  it.each([
    ["png", photo("png")],
    ["jpeg", photo("jpeg")],
    ["webp", photo("webp")],
    ["gif", photo("gif")],
  ])("avatarUrl: %s → 200 и сохраняется", async (_case, avatarUrl) => {
    const { app } = createApp();

    const res = await putProfile(app, { avatarUrl });

    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toBe(avatarUrl);
  });
});

describe("PUT /api/users/me/notifications — валидация", () => {
  it.each([
    ["лишнее поле userId", { pushEnabled: false, userId: "user-2" }],
    ["лишнее поле email", { email: "evil@example.com" }],
    ["pushEnabled не boolean", { pushEnabled: "false" }],
    ["deadlineNotifications число", { deadlineNotifications: 0 }],
  ])("%s → 400 и настройки не меняются", async (_case, body) => {
    const { app, notifRepo } = createApp();
    const before = (await notifRepo.findByUserId(USER_ID)).value.toJSON();

    const res = await putNotifications(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const after = (await notifRepo.findByUserId(USER_ID)).value.toJSON();
    expect(after).toEqual(before);
  });

  it("чужие настройки не меняются через userId в теле", async () => {
    const { app, notifRepo } = createApp();
    const before = (await notifRepo.findByUserId("user-2")).value.toJSON();

    await putNotifications(app, { userId: "user-2", pushEnabled: false });

    expect((await notifRepo.findByUserId("user-2")).value.toJSON()).toEqual(before);
  });

  it("тело как в Flutter (NotificationSettings.toJson) → 200", async () => {
    const { app } = createApp();
    const res = await putNotifications(app, {
      pushEnabled: true,
      deadlineNotifications: false,
      scheduleNotifications: true,
      announcementNotifications: false,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.deadlineNotifications).toBe(false);
  });
});
