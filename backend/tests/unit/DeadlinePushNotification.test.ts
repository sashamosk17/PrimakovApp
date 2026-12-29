import { ProcessDeadlineNotificationsUseCase } from "../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockDeadlineNotificationLogRepository } from "../../src/infrastructure/database/memory/MockDeadlineNotificationLogRepository";
import { MockPushNotificationService } from "../../src/infrastructure/external-services/MockPushNotificationService";
import { Deadline } from "../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";
import { randomUUID } from "crypto";
import { Result } from "../../src/shared/Result";

describe("ProcessDeadlineNotificationsUseCase (Push Alerts for 24h and 2h)", () => {
  let deadlineRepo: MockDeadlineRepository;
  let notificationRepo: MockNotificationPreferencesRepository;
  let logRepo: MockDeadlineNotificationLogRepository;
  let pushService: MockPushNotificationService;
  let useCase: ProcessDeadlineNotificationsUseCase;

  const now = new Date("2026-11-02T12:00:00.000Z");

  beforeEach(() => {
    deadlineRepo = new MockDeadlineRepository();
    // clear default mock deadlines for deterministic testing
    Reflect.set(deadlineRepo, "deadlines", []);
    notificationRepo = new MockNotificationPreferencesRepository();
    logRepo = new MockDeadlineNotificationLogRepository();
    pushService = new MockPushNotificationService();

    useCase = new ProcessDeadlineNotificationsUseCase(
      deadlineRepo,
      notificationRepo,
      logRepo,
      pushService
    );
  });

  it("не напоминает о дедлайне без срока (BE-302)", async () => {
    await deadlineRepo.save(
      new Deadline(randomUUID(), "Купить тетради", "", null, randomUUID(), DeadlineStatus.PENDING, now)
    );

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value).toEqual({ checkedCount: 0, sentCount: 0 });
  });

  it("should send a 24h alert for a pending deadline due in 24 hours", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000); // exactly 24h away

    const deadline = new Deadline(
      deadlineId,
      "Курсовой проект",
      "Сдать финальный отчет",
      dueDate,
      userId,
      DeadlineStatus.PENDING,
      now,
      now,
      undefined,
      "Информатика"
    );
    await deadlineRepo.save(deadline);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(1);
    expect(pushService.sentNotifications).toHaveLength(1);

    const sent = pushService.sentNotifications[0];
    expect(sent.userId).toBe(userId);
    expect(sent.data.type).toBe("DEADLINE_ALERT");
    expect(sent.data.hoursRemaining).toBe(24);
    expect(sent.data.deadlineId).toBe(deadlineId);
    expect(sent.title).toContain("24");

    // Verify logged in notification history to avoid duplicate send
    const isLogged = await logRepo.hasNotificationBeenSent(deadlineId, 24);
    expect(isLogged.value).toBe(true);
  });

  it("should send an urgent 2h alert for a pending deadline due in 2 hours", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 2 * 60 * 60 * 1000); // 2 hours away

    const deadline = new Deadline(
      deadlineId,
      "Лабораторная работа №3",
      "Загрузить файл на портал",
      dueDate,
      userId,
      DeadlineStatus.PENDING,
      now,
      now,
      undefined,
      "Физика"
    );
    await deadlineRepo.save(deadline);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(1);
    expect(pushService.sentNotifications).toHaveLength(1);

    const sent = pushService.sentNotifications[0];
    expect(sent.data.hoursRemaining).toBe(2);
    expect(sent.title).toContain("Срочно");
    expect(sent.title).toContain("2");

    const isLogged = await logRepo.hasNotificationBeenSent(deadlineId, 2);
    expect(isLogged.value).toBe(true);
  });

  it("should not resend 24h alert if it has already been sent", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 23.5 * 60 * 60 * 1000);

    const deadline = new Deadline(
      deadlineId,
      "ДЗ по литературе",
      "Прочитать главу 4",
      dueDate,
      userId,
      DeadlineStatus.PENDING,
      now,
      now,
      undefined,
      "Литература"
    );
    await deadlineRepo.save(deadline);

    // Mark 24h alert as already sent
    await logRepo.markNotificationSent(deadlineId, 24, now, now);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(0);
    expect(pushService.sentNotifications).toHaveLength(0);
  });

  it("should send 2h alert even if 24h alert was previously sent", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 1.5 * 60 * 60 * 1000); // 1.5 hours away

    const deadline = new Deadline(
      deadlineId,
      "Контрольный срез",
      "Подготовиться к тесту",
      dueDate,
      userId,
      DeadlineStatus.PENDING,
      now,
      now,
      undefined,
      "Химия"
    );
    await deadlineRepo.save(deadline);

    // 24h was already sent yesterday
    await logRepo.markNotificationSent(deadlineId, 24, new Date(now.getTime() - 22 * 60 * 60 * 1000), dueDate);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(1);
    expect(pushService.sentNotifications[0].data.hoursRemaining).toBe(2);

    const is2hLogged = await logRepo.hasNotificationBeenSent(deadlineId, 2);
    expect(is2hLogged.value).toBe(true);
  });

  it("настройки не прочитались → не шлёт и повторяет на следующем тике (BE-166)", async () => {
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const dueDate = new Date(now.getTime() + 60 * 60 * 1000);
    const deadline = new Deadline(randomUUID(), "Эссе", "", dueDate, randomUUID(), DeadlineStatus.PENDING, now);
    await deadlineRepo.save(deadline);
    jest.spyOn(notificationRepo, "findByUserId").mockResolvedValueOnce(Result.fail("db down"));

    const failed = await useCase.execute({ referenceTime: now });
    const retried = await useCase.execute({ referenceTime: now });

    expect(failed.value.sentCount).toBe(0);
    expect(retried.value.sentCount).toBe(1);
    expect(errorLog).toHaveBeenCalledTimes(1);
    errorLog.mockRestore();
  });

  it("should suppress notification if user has disabled deadline push in preferences", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const deadline = new Deadline(
      deadlineId,
      "Тест по обществознанию",
      "Подготовка",
      dueDate,
      userId,
      DeadlineStatus.PENDING,
      now,
      now,
      undefined,
      "Обществознание"
    );
    await deadlineRepo.save(deadline);

    // User preferences disable deadline notifications
    await notificationRepo.update(userId, { deadlineNotifications: false });

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(0);
    expect(pushService.sentNotifications).toHaveLength(0);
  });

  it("should ignore completed deadlines", async () => {
    const userId = randomUUID();
    const deadlineId = randomUUID();
    const dueDate = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    const deadline = new Deadline(
      deadlineId,
      "Уже сделано",
      "Все готово",
      dueDate,
      userId,
      DeadlineStatus.COMPLETED,
      now,
      now,
      now,
      "Алгебра"
    );
    await deadlineRepo.save(deadline);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(0);
    expect(pushService.sentNotifications).toHaveLength(0);
  });

  const dueIn2h = (userId = randomUUID()) =>
    new Deadline(
      randomUUID(), "ДЗ", "Описание", new Date(now.getTime() + 2 * 60 * 60 * 1000),
      userId, DeadlineStatus.PENDING, now, now
    );

  it("два параллельных запуска отправляют один пуш (BE-152)", async () => {
    await deadlineRepo.save(dueIn2h());
    const send = jest.spyOn(pushService, "send");

    const results = await Promise.all([
      useCase.execute({ referenceTime: now }),
      useCase.execute({ referenceTime: now }),
    ]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.value.sentCount).sort()).toEqual([0, 1]);
  });

  it.each([
    ["вернула ошибку", async () => Result.fail<void>("fcm unavailable")],
    ["бросила исключение", async () => Promise.reject(new Error("fcm timeout"))],
  ])("отправка %s: порог не помечен, следующий запуск повторяет, остальные получают пуш (BE-152)", async (_name, fail) => {
    const broken = dueIn2h();
    const other = dueIn2h();
    await deadlineRepo.save(broken);
    await deadlineRepo.save(other);
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(pushService, "send").mockImplementationOnce(fail);

    const first = await useCase.execute({ referenceTime: now });

    expect(first.value.sentCount).toBe(1);
    expect((await logRepo.hasNotificationBeenSent(broken.id, 2)).value).toBe(false);
    expect((await useCase.execute({ referenceTime: now })).value.sentCount).toBe(1);
    expect(pushService.sentNotifications.map((n) => n.data.deadlineId)).toEqual([other.id, broken.id]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("не записался журнал — пуш не отправляется (BE-152)", async () => {
    await deadlineRepo.save(dueIn2h());
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(logRepo, "markNotificationSent").mockResolvedValue(Result.fail("db down"));

    const result = await useCase.execute({ referenceTime: now });

    expect(result.value.sentCount).toBe(0);
    expect(pushService.sentNotifications).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("при сбое чтения журнала не отправляет пуш и продолжает с другими дедлайнами (BE-107)", async () => {
    const userId = randomUUID();
    const dueDate = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const make = (id: string) =>
      new Deadline(id, "ДЗ", "Описание", dueDate, userId, DeadlineStatus.PENDING, now, now);
    const brokenId = randomUUID();
    const okId = randomUUID();
    await deadlineRepo.save(make(brokenId));
    await deadlineRepo.save(make(okId));
    const original = logRepo.hasNotificationBeenSent.bind(logRepo);
    jest
      .spyOn(logRepo, "hasNotificationBeenSent")
      .mockImplementation(async (id, threshold) =>
        id === brokenId ? Result.fail<boolean>("db down") : original(id, threshold)
      );
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await useCase.execute({ referenceTime: now });

    expect(result.isSuccess).toBe(true);
    expect(result.value.sentCount).toBe(1);
    expect(pushService.sentNotifications.map((n) => n.data.deadlineId)).toEqual([okId]);
    expect((await original(brokenId, 2)).value).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
