/** BE-176: список уведомлений — только свои, страницы, отметка прочитанным. */
import express from "express";
import request from "supertest";
import { NewUserNotification } from "../../src/domain/entities/UserNotification";
import { MockUserNotificationRepository } from "../../src/infrastructure/database/memory/MockUserNotificationRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { notificationRoutes } from "../../src/presentation/routes/notificationRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const ME = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const OTHER = "3f4e5d6c-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const UNKNOWN = "8c8f2d2b-1a6f-4d66-8e1f-4a2b3c4d5e6f";
const START = Date.parse("2026-10-01T10:00:00.000Z");
const ROLES: Role[] = ["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"];

const auth = (userId = ME, role: Role = "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId, email: "u@primakov.school", role, permissions: [] })}`,
});

describe("/api/notifications (BE-176)", () => {
  let repo: MockUserNotificationRepository;
  let app: express.Express;

  const add = async (userId: string, minute: number, overrides: Partial<NewUserNotification> = {}) => {
    await repo.saveMany(
      [{ userId, type: "SCHEDULE_CHANGE", title: `n${minute}`, body: "текст", data: { lessonId: "l-1" }, ...overrides }],
      new Date(START + minute * 60_000)
    );
    return (await repo.getPage(userId, { limit: 1, offset: 0 })).value.notifications[0].id;
  };
  const list = (query = "", headers = auth()) => request(app).get(`/api/notifications${query}`).set(headers);
  const read = (id: string, headers = auth()) => request(app).patch(`/api/notifications/${id}/read`).set(headers);
  const readAll = (headers = auth()) => request(app).patch("/api/notifications/read-all").set(headers);

  beforeEach(() => {
    repo = new MockUserNotificationRepository();
    app = express();
    app.use(express.json());
    app.use("/api/notifications", notificationRoutes(repo));
    app.use(errorHandlerMiddleware);
  });
  afterEach(() => jest.restoreAllMocks());

  it("без токена — 401 на всех маршрутах", async () => {
    const responses = await Promise.all([list("", {} as never), read(UNKNOWN, {} as never), readAll({} as never)]);

    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  it.each(ROLES)("%s видит и отмечает свои", async (role) => {
    const id = await add(ME, 0);

    expect((await list("", auth(ME, role))).body.data.notifications).toHaveLength(1);
    expect((await read(id, auth(ME, role))).status).toBe(200);
    expect((await readAll(auth(ME, role))).status).toBe(200);
  });

  it("поля ответа — как у FormattedNotification во Flutter, без служебных", async () => {
    await add(ME, 0, { type: "DEADLINE_ALERT", data: { deadlineId: "d-1", hoursRemaining: 2 }, dedupeKey: "secret-key" });
    await add(ME, 1);

    const { data } = (await list()).body;

    expect(data).toEqual({
      unreadCount: 2,
      notifications: [
        {
          id: expect.any(String), type: "SCHEDULE_CHANGE", title: "n1", body: "текст", priority: "normal", hoursRemaining: null,
          receivedAt: "2026-10-01T10:01:00.000Z", payload: { type: "SCHEDULE_CHANGE", lessonId: "l-1" }, isRead: false,
        },
        {
          id: expect.any(String), type: "DEADLINE_ALERT", title: "n0", body: "текст", priority: "urgent", hoursRemaining: 2,
          receivedAt: "2026-10-01T10:00:00.000Z", payload: { type: "DEADLINE_ALERT", deadlineId: "d-1", hoursRemaining: 2 }, isRead: false,
        },
      ],
    });
  });

  it("страницы: новые сначала, число непрочитанных — по всему списку; за концом — пусто", async () => {
    for (let i = 0; i < 5; i++) await add(ME, i);

    const page = (await list("?limit=2&offset=1")).body.data;
    const beyond = (await list("?offset=5")).body.data;

    expect(page.notifications.map((n: { title: string }) => n.title)).toEqual(["n3", "n2"]);
    expect(page.unreadCount).toBe(5);
    expect(beyond).toEqual({ notifications: [], unreadCount: 5 });
  });

  it("по умолчанию — 50 записей", async () => {
    for (let i = 0; i < 51; i++) await add(ME, i);

    expect((await list()).body.data.notifications).toHaveLength(50);
  });

  it.each(["?limit=0", "?limit=101", "?limit=abc", "?limit=-1", "?offset=-1", "?offset=1000001", "?limit=1&limit=2"])(
    "%s → 400", async (query) => {
      const res = await list(query);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

  it("чужие не видны, userId из запроса не действует", async () => {
    await add(OTHER, 0);

    expect((await list(`?userId=${OTHER}`)).body.data).toEqual({ notifications: [], unreadCount: 0 });
  });

  it.each(ROLES)("%s: чужое и несуществующее — одинаковый 404, чужое не меняется", async (role) => {
    const foreign = await add(OTHER, 0);

    const [other, unknown] = [await read(foreign, auth(ME, role)), await read(UNKNOWN, auth(ME, role))];

    expect(other.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(other.body).toEqual(unknown.body);
    expect((await repo.getPage(OTHER, { limit: 1, offset: 0 })).value.unreadCount).toBe(1);
  });

  it("не-UUID → 400", async () => {
    const res = await read("abc");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("повторная отметка — 200, время первого прочтения не меняется", async () => {
    const id = await add(ME, 0);

    const first = await read(id);
    const readAt = (await repo.getPage(ME, { limit: 1, offset: 0 })).value.notifications[0].readAt;
    const second = await read(id);

    expect(first.body.data).toMatchObject({ id, isRead: true });
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect((await repo.getPage(ME, { limit: 1, offset: 0 })).value.notifications[0].readAt).toEqual(readAt);
    expect((await list()).body.data.unreadCount).toBe(0);
  });

  it("read-all отмечает только свои, повтор — 0", async () => {
    await add(ME, 0);
    await add(ME, 1);
    await add(OTHER, 0);

    expect((await readAll()).body).toEqual({ status: "success", data: { updatedCount: 2 } });
    expect((await readAll()).body.data.updatedCount).toBe(0);

    expect((await list()).body.data.unreadCount).toBe(0);
    expect((await list("", auth(OTHER))).body.data.unreadCount).toBe(1);
  });

  it("сбой хранилища — 500 без подробностей", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(repo, "getPage").mockResolvedValue(Result.fail("relation secret"));
    jest.spyOn(repo, "markRead").mockResolvedValue(Result.fail("relation secret"));
    jest.spyOn(repo, "markAllRead").mockRejectedValue(new Error("relation secret"));

    for (const res of [await list(), await read(UNKNOWN), await readAll()]) {
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("secret");
    }
  });
});
