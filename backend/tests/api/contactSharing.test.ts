/**
 * BE-307: владелец контактов сам решает, видят ли другие его телефон и Telegram.
 * По умолчанию оба выключены; дата рождения и VK переключателями не открываются (VIS-01).
 */
import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { TEACHER_1, USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

const PHONE = "+7 (999) 222-33-44";
const TELEGRAM = "@maria_sokolova_gym";

function createApp() {
  const repo = withUuidIds(new MockUserRepository(), "users");
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes(repo, { sessionRepository: repo.sessions }));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: repo,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      announcementRepository: new MockAnnouncementRepository(),
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

const as = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});
const owner = as(USER_2, "STUDENT");
const classmate = as(USER_1, "STUDENT");

const save = (app: express.Express, body: object) => request(app).put("/api/users/me").set(owner).send(body);

/** Карточка USER_2 во всех ответах, где её видят другие. */
async function cardsSeenBy(app: express.Express, viewer: { Authorization: string }) {
  const profile = await request(app).get(`/api/users/${USER_2}/profile`).set(viewer);
  const directory = await request(app).get("/api/users/directory?query=Соколова").set(viewer);
  const listed = directory.body.data.users.find((u: { id: string }) => u.id === USER_2);
  expect(profile.status).toBe(200);
  expect(listed).toBeDefined();
  return [profile.body.data, listed];
}

describe("Переключатели видимости контактов (BE-307)", () => {
  it("401 без токена, настройка не меняется", async () => {
    const { app, repo } = createApp();

    const res = await request(app).put("/api/users/me").send({ showPhone: true });

    expect(res.status).toBe(401);
    expect((await repo.findById(USER_2)).value!.showPhone).toBe(false);
  });

  it("по умолчанию оба выключены, владелец видит их в своём профиле", async () => {
    const { app } = createApp();

    const res = await request(app).get("/api/users/me").set(owner);

    expect(res.body.data).toMatchObject({ showPhone: false, showTelegram: false, phone: PHONE });
  });

  it.each([
    [{ showPhone: true }, { phone: PHONE }, "telegram"],
    [{ showTelegram: true }, { telegram: TELEGRAM }, "phone"],
  ])("%j открывает только свой контакт — в профиле и справочнике", async (change, shown, hidden) => {
    const { app } = createApp();

    expect((await save(app, change)).status).toBe(200);

    for (const card of await cardsSeenBy(app, classmate)) {
      expect(card).toMatchObject(shown);
      for (const field of [hidden, "birthDate", "vkId", "isBirthdayToday", "showPhone", "showTelegram"]) {
        expect(card).not.toHaveProperty(field);
      }
    }
  });

  it.each([
    ["STUDENT", USER_1],
    ["TEACHER", TEACHER_1],
    ["STAFF", TEACHER_1],
  ] as const)("%s видит открытые контакты, а после выключения — нет", async (role, viewerId) => {
    const { app } = createApp();
    const viewer = as(viewerId, role);

    await save(app, { showPhone: true, showTelegram: true });
    for (const card of await cardsSeenBy(app, viewer)) expect(card).toMatchObject({ phone: PHONE, telegram: TELEGRAM });

    await save(app, { showPhone: false, showTelegram: false });
    for (const card of await cardsSeenBy(app, viewer)) {
      expect(card).not.toHaveProperty("phone");
      expect(card).not.toHaveProperty("telegram");
    }
  });

  it("администрация видит контакты при выключенных переключателях", async () => {
    const { app } = createApp();

    for (const card of await cardsSeenBy(app, as("admin-1", "ADMIN"))) {
      expect(card).toMatchObject({ phone: PHONE, telegram: TELEGRAM });
    }
  });

  it("старый APK шлёт все контакты без переключателей — выбор не сбрасывается", async () => {
    const { app } = createApp();
    await save(app, { showPhone: true });

    const res = await save(app, {
      firstName: "Мария", lastName: "Соколова", birthDate: "2010-07-25", phone: "+7 999 555-44-33", telegram: TELEGRAM,
    });

    expect(res.body.data).toMatchObject({ showPhone: true, showTelegram: false });
    const [profile] = await cardsSeenBy(app, classmate);
    expect(profile.phone).toBe("+7 999 555-44-33");
    expect(profile).not.toHaveProperty("telegram");
  });

  it("чужая настройка в теле не меняется: id игнорировать нельзя — 400", async () => {
    const { app, repo } = createApp();

    const res = await request(app).put("/api/users/me").set(classmate).send({ id: USER_2, showPhone: true });

    expect(res.status).toBe(400);
    expect((await repo.findById(USER_2)).value!.showPhone).toBe(false);
    expect((await repo.findById(USER_1)).value!.showPhone).toBe(false);
  });

  it.each(["true", 1, null])("не булево значение %j → 400", async (value) => {
    const { app } = createApp();

    const res = await save(app, { showPhone: value });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe("showPhone");
  });

  it.each(["put", "patch"] as const)("администратор (%s) не может открыть чужие контакты", async (method) => {
    const { app, repo } = createApp();

    const res = await request(app)[method](`/api/admin/users/${USER_2}`).set(as("admin-1", "ADMIN")).send({ showPhone: true });

    expect(res.status).toBe(400);
    expect((await repo.findById(USER_2)).value!.showPhone).toBe(false);
  });
});
