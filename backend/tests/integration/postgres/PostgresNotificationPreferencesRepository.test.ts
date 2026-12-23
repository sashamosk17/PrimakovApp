/**
 * Настройки уведомлений в Postgres (BE-166): отключённое в профиле не отправляется и переживает перезапуск.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import express from "express";
import request from "supertest";
import {
  PostgresSessionRepository,
  PostgresDeadlineNotificationLogRepository,
  PostgresDeadlineRepository,
  PostgresNotificationPreferencesRepository,
  PostgresUserRepository,
} from "../../../src/infrastructure/database/postgres";
import { ProcessDeadlineNotificationsUseCase } from "../../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { MockPushNotificationService } from "../../../src/infrastructure/external-services/MockPushNotificationService";
import { Deadline } from "../../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../../src/domain/value-objects/DeadlineStatus";
import { userRoutes } from "../../../src/presentation/routes/userRoutes";
import { signToken } from "../../../src/shared/utils/jwt";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const NOW = new Date("2026-10-01T10:00:00.000Z");

describeWithDb("PostgresNotificationPreferencesRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresNotificationPreferencesRepository;
  let userId: string;

  const insertUser = async (): Promise<string> => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Иван', 'Петров', 'STUDENT', NOW(), NOW())`,
      [id, `${id}@primakov.school`],
    );
    return id;
  };

  const putSettings = (settings: object) => {
    const app = express();
    app.use(express.json());
    app.use("/api/users", userRoutes(new PostgresUserRepository(db.pool), { sessionRepository: new PostgresSessionRepository(db.pool), notificationRepository: repo }));
    const token = signToken({ userId, email: "me@primakov.school", role: "STUDENT", permissions: [] });
    return request(app).put("/api/users/me/notifications").set("Authorization", `Bearer ${token}`).send(settings);
  };

  beforeAll(async () => {
    db = await createTestDatabase("notif_prefs_repo");
    repo = new PostgresNotificationPreferencesRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    userId = await insertUser();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  it("без сохранённых настроек всё включено, чтение строку не создаёт", async () => {
    const prefs = (await repo.findByUserId(userId)).value;

    expect(prefs).toMatchObject({
      userId,
      pushEnabled: true,
      deadlineNotifications: true,
      scheduleNotifications: true,
      announcementNotifications: true,
    });
    expect((await db.pool.query("SELECT 1 FROM notification_preferences")).rowCount).toBe(0);
  });

  it("сохраняет и обновляет каждое поле, чужие настройки не трогает", async () => {
    const other = await insertUser();
    const first = { pushEnabled: false, deadlineNotifications: true, scheduleNotifications: false, announcementNotifications: true };
    const second = { pushEnabled: true, deadlineNotifications: false, scheduleNotifications: true, announcementNotifications: false };

    for (const settings of [first, second]) {
      const saved = await repo.update(userId, settings);

      expect(saved.value).toMatchObject({ userId, ...settings });
      expect((await repo.findByUserId(userId)).value).toEqual(saved.value);
    }
    expect((await repo.findByUserId(other)).value.pushEnabled).toBe(true);
  });

  it.each(["pushEnabled", "deadlineNotifications", "scheduleNotifications", "announcementNotifications"] as const)(
    "меняет только %s: в новой строке остальное по умолчанию, в существующей — прежнее",
    async (field) => {
      const on = { pushEnabled: true, deadlineNotifications: true, scheduleNotifications: true, announcementNotifications: true };
      const off = { pushEnabled: false, deadlineNotifications: false, scheduleNotifications: false, announcementNotifications: false };

      expect((await repo.update(userId, { [field]: false })).value).toMatchObject({ ...on, [field]: false });
      await repo.update(userId, off);
      expect((await repo.update(userId, { [field]: true })).value).toMatchObject({ ...off, [field]: true });
    },
  );

  it("настройки стираются вместе с пользователем", async () => {
    await repo.update(userId, { pushEnabled: false });

    await db.pool.query("DELETE FROM users WHERE id = $1", [userId]);

    expect((await db.pool.query("SELECT 1 FROM notification_preferences")).rowCount).toBe(0);
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.update(randomUUID(), {})).isFailure).toBe(true); // нет такого пользователя
    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    expect((await repo.findByUserId(userId)).isFailure).toBe(true);
  });

  it("одновременные PUT с разными полями: оба изменения сохранены (BE-210)", async () => {
    // Если запись снова начнёт опираться на чтение, оба запроса прочитают одно состояние.
    const read = repo.findByUserId.bind(repo);
    let release: () => void = () => undefined;
    const bothRead = new Promise<void>((resolve) => (release = resolve));
    let reads = 0;
    const spy = jest.spyOn(repo, "findByUserId").mockImplementation(async (id) => {
      const result = await read(id);
      if (++reads === 2) release();
      await bothRead;
      return result;
    });

    const responses = await Promise.all([putSettings({ pushEnabled: false }), putSettings({ scheduleNotifications: false })]);
    spy.mockRestore();

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect((await repo.findByUserId(userId)).value).toMatchObject({
      pushEnabled: false,
      deadlineNotifications: true,
      scheduleNotifications: false,
      announcementNotifications: true,
    });
  });

  it.each([
    [{ deadlineNotifications: false }, 0],
    [{ pushEnabled: false }, 0],
    [{ scheduleNotifications: false }, 1],
  ])("PUT /me/notifications %j → после перезапуска отправлено %i", async (settings, sent) => {
    const deadlines = new PostgresDeadlineRepository(db.pool);
    const due = new Date(NOW.getTime() + 60 * 60 * 1000);
    await deadlines.save(new Deadline(randomUUID(), "Эссе", "", due, userId, DeadlineStatus.PENDING, NOW));

    const res = await putSettings(settings);
    const push = new MockPushNotificationService();
    const worker = new ProcessDeadlineNotificationsUseCase(
      deadlines,
      new PostgresNotificationPreferencesRepository(db.pool), // новый экземпляр — как после перезапуска
      new PostgresDeadlineNotificationLogRepository(db.pool),
      push,
    );
    const result = await worker.execute({ referenceTime: NOW });

    expect(res.status).toBe(200);
    expect(result.value).toEqual({ checkedCount: 1, sentCount: sent });
    expect(push.sentNotifications).toHaveLength(sent);
  });
});
