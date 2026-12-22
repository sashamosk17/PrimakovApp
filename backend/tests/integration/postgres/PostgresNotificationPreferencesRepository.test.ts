/**
 * Настройки уведомлений в Postgres (BE-166): отключённое в профиле не отправляется и переживает перезапуск.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import express from "express";
import request from "supertest";
import {
  PostgresDeadlineNotificationLogRepository,
  PostgresDeadlineRepository,
  PostgresNotificationPreferencesRepository,
  PostgresUserRepository,
} from "../../../src/infrastructure/database/postgres";
import { ProcessDeadlineNotificationsUseCase } from "../../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { MockPushNotificationService } from "../../../src/infrastructure/external-services/MockPushNotificationService";
import { NotificationPreferences } from "../../../src/domain/entities/NotificationPreferences";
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

  beforeAll(async () => {
    db = await createTestDatabase("notif_prefs_repo");
    repo = new PostgresNotificationPreferencesRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    userId = await insertUser();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop());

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
    const first = new NotificationPreferences(userId, false, true, false, true, NOW);
    const second = new NotificationPreferences(userId, true, false, true, false, new Date("2026-10-02T10:00:00.000Z"));

    expect((await repo.save(first)).isSuccess).toBe(true);
    expect((await repo.findByUserId(userId)).value).toEqual(first);
    expect((await repo.save(second)).isSuccess).toBe(true);
    expect((await repo.findByUserId(userId)).value).toEqual(second);
    expect((await repo.findByUserId(other)).value.pushEnabled).toBe(true);
  });

  it("настройки стираются вместе с пользователем", async () => {
    await repo.save(new NotificationPreferences(userId, false));

    await db.pool.query("DELETE FROM users WHERE id = $1", [userId]);

    expect((await db.pool.query("SELECT 1 FROM notification_preferences")).rowCount).toBe(0);
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.save(new NotificationPreferences(randomUUID()))).isFailure).toBe(true); // нет такого пользователя
    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    expect((await repo.findByUserId(userId)).isFailure).toBe(true);
  });

  it.each([
    [{ deadlineNotifications: false }, 0],
    [{ pushEnabled: false }, 0],
    [{ scheduleNotifications: false }, 1],
  ])("PUT /me/notifications %j → после перезапуска отправлено %i", async (settings, sent) => {
    const deadlines = new PostgresDeadlineRepository(db.pool);
    const due = new Date(NOW.getTime() + 60 * 60 * 1000);
    await deadlines.save(new Deadline(randomUUID(), "Эссе", "", due, userId, DeadlineStatus.PENDING, NOW));
    const app = express();
    app.use(express.json());
    app.use("/api/users", userRoutes(new PostgresUserRepository(db.pool), { notificationRepository: repo }));
    const token = signToken({ userId, email: "me@primakov.school", role: "STUDENT", permissions: [] });

    const res = await request(app).put("/api/users/me/notifications").set("Authorization", `Bearer ${token}`).send(settings);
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
