/** BE-176: запись уведомлений в список пользователя — настройки, дубли, сбои, срок хранения. */
import { CreateNotificationsUseCase } from "../../src/application/notification/CreateNotificationsUseCase";
import { PurgeExpiredNotificationsUseCase } from "../../src/application/notification/PurgeExpiredNotificationsUseCase";
import { NewUserNotification } from "../../src/domain/entities/UserNotification";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockUserNotificationRepository } from "../../src/infrastructure/database/memory/MockUserNotificationRepository";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";

const NOW = new Date("2026-10-01T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const draft = (userId: string, overrides: Partial<NewUserNotification> = {}): NewUserNotification => ({
  userId,
  type: "SCHEDULE_CHANGE",
  title: "Замена в расписании",
  body: "Урок проведёт другой учитель",
  data: {},
  ...overrides,
});

describe("CreateNotificationsUseCase (BE-176)", () => {
  let repo: MockUserNotificationRepository;
  let prefs: MockNotificationPreferencesRepository;
  let create: CreateNotificationsUseCase;
  let errorSpy: jest.SpyInstance;

  const listOf = async (userId: string) => (await repo.getPage(userId, { limit: 100, offset: 0 })).value.notifications;

  beforeEach(() => {
    repo = new MockUserNotificationRepository();
    prefs = new MockNotificationPreferencesRepository();
    create = new CreateNotificationsUseCase(repo, prefs);
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("пишет пачку одним вызовом хранилища, запись непрочитанная", async () => {
    const save = jest.spyOn(repo, "saveMany");

    expect((await create.execute([draft("u-1"), draft("u-2")], NOW)).value).toBe(2);

    expect(save).toHaveBeenCalledTimes(1);
    expect((await listOf("u-1"))[0]).toMatchObject({ userId: "u-1", createdAt: NOW, readAt: null });
  });

  it("пустая пачка в хранилище не идёт", async () => {
    const save = jest.spyOn(repo, "saveMany");

    expect((await create.execute([], NOW)).value).toBe(0);

    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ["deadlineNotifications", "DEADLINE_ALERT"],
    ["scheduleNotifications", "SCHEDULE_CHANGE"],
  ] as const)("%s выключено — %s не создаётся, другой тип и другие пользователи получают", async (setting, type) => {
    await prefs.update("u-1", { [setting]: false });
    const otherType = type === "DEADLINE_ALERT" ? "SCHEDULE_CHANGE" : "DEADLINE_ALERT";

    await create.execute([draft("u-1", { type }), draft("u-1", { type: otherType }), draft("u-2", { type })], NOW);

    expect((await listOf("u-1")).map((n) => n.type)).toEqual([otherType]);
    expect(await listOf("u-2")).toHaveLength(1);
  });

  it("выключенный push на список не влияет; решение по выезду настройками типов не отключается", async () => {
    await prefs.update("u-1", {
      pushEnabled: false, deadlineNotifications: false, scheduleNotifications: false, announcementNotifications: false,
    });
    await prefs.update("u-2", { pushEnabled: false });

    await create.execute([draft("u-1", { type: "LEAVE_DECISION" }), draft("u-2")], NOW);

    expect(await listOf("u-1")).toHaveLength(1);
    expect(await listOf("u-2")).toHaveLength(1);
  });

  it("настройки находятся и при другом регистре id", async () => {
    await prefs.update("abc", { scheduleNotifications: false });

    expect((await create.execute([draft("ABC")], NOW)).value).toBe(0);
  });

  it("повтор с тем же ключом не создаёт дубль и не сбрасывает прочтение", async () => {
    await create.execute([draft("u-1", { dedupeKey: "k" })], NOW);
    const [first] = await listOf("u-1");
    await repo.markRead(first.id, "u-1", NOW);

    expect((await create.execute([draft("u-1", { dedupeKey: "k" }), draft("u-2", { dedupeKey: "k" })], NOW)).value).toBe(1);

    expect(await listOf("u-1")).toEqual([expect.objectContaining({ id: first.id, readAt: NOW })]);
  });

  it("настройки не прочитались — не пишет: тип мог быть выключен", async () => {
    jest.spyOn(prefs, "findByUserIds").mockResolvedValue(Result.fail("db down"));

    expect((await create.execute([draft("u-1")], NOW)).error).toBe(STORAGE_FAILURE);

    expect(await listOf("u-1")).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
  });

  it.each([
    ["вернуло ошибку", async () => Result.fail<number>("db down")],
    ["бросило исключение", async () => Promise.reject(new Error("db down"))],
  ])("хранилище %s — Result.fail и запись в лог без текста уведомления", async (_name, fail) => {
    jest.spyOn(repo, "saveMany").mockImplementation(fail);

    expect((await create.execute([draft("u-1")], NOW)).error).toBe(STORAGE_FAILURE);

    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("другой учитель");
  });
});

describe("PurgeExpiredNotificationsUseCase (BE-176)", () => {
  it("удаляет старше срока, граница остаётся", async () => {
    const repo = new MockUserNotificationRepository();
    for (const days of [89, 90, 91]) {
      await repo.saveMany([draft("u-1", { title: `${days}` })], new Date(NOW.getTime() - days * DAY_MS));
    }

    const purged = await new PurgeExpiredNotificationsUseCase(repo, { retentionDays: 90, now: () => NOW }).execute();

    expect(purged.value).toBe(1);
    const { notifications } = (await repo.getPage("u-1", { limit: 10, offset: 0 })).value;
    expect(notifications.map((n) => n.title)).toEqual(["89", "90"]);
  });

  it.each([0, -1, 1.5, NaN])("срок %p отклоняется", (retentionDays) => {
    expect(() => new PurgeExpiredNotificationsUseCase(new MockUserNotificationRepository(), { retentionDays })).toThrow(
      "Invalid notification retention period"
    );
  });
});
