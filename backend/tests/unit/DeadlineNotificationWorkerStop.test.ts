import { randomUUID } from "crypto";
import { DeadlineNotificationWorker } from "../../src/application/deadline/DeadlineNotificationWorker";
import { ProcessDeadlineNotificationsUseCase } from "../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockDeadlineNotificationLogRepository } from "../../src/infrastructure/database/memory/MockDeadlineNotificationLogRepository";
import { MockPushNotificationService } from "../../src/infrastructure/external-services/MockPushNotificationService";
import { Deadline } from "../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";
import { Result } from "../../src/shared/Result";

const NOW = new Date("2026-11-02T12:00:00.000Z");
const IN_TWO_HOURS = new Date("2026-11-02T14:00:00.000Z");

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

describe("DeadlineNotificationWorker: остановка посреди тика (BE-237)", () => {
  let logRepo: MockDeadlineNotificationLogRepository;
  let pushService: MockPushNotificationService;
  let worker: DeadlineNotificationWorker;
  let deadlineIds: string[];

  beforeEach(async () => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const deadlineRepo = new MockDeadlineRepository();
    Reflect.set(deadlineRepo, "deadlines", []);
    deadlineIds = [randomUUID(), randomUUID()];
    for (const id of deadlineIds) {
      await deadlineRepo.save(
        new Deadline(id, "Лабораторная", "Отчёт", IN_TWO_HOURS, randomUUID(), DeadlineStatus.PENDING, NOW, NOW)
      );
    }
    logRepo = new MockDeadlineNotificationLogRepository();
    pushService = new MockPushNotificationService();
    worker = new DeadlineNotificationWorker(
      new ProcessDeadlineNotificationsUseCase(
        deadlineRepo,
        new MockNotificationPreferencesRepository(),
        logRepo,
        pushService
      ),
      60_000
    );
  });

  afterEach(async () => {
    await worker.stop();
    jest.restoreAllMocks();
  });

  /** Первая отправка висит, пока тест не вызовет finish. */
  function holdFirstSend() {
    let finish!: (result: Result<void>) => void;
    const held = new Promise<Result<void>>((resolve) => (finish = resolve));
    const send = jest.spyOn(pushService, "send").mockReturnValueOnce(held as ReturnType<typeof pushService.send>);
    return { send, finish };
  }

  const wasSent = async (id: string) => (await logRepo.hasNotificationBeenSent(id, 2)).value;

  it("stop() ждёт идущую отправку: после неудачи порог успевает освободиться", async () => {
    const { send, finish } = holdFirstSend();
    const tick = worker.tick(NOW);
    await nextTurn();
    expect(send).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = Promise.resolve(worker.stop()).then(() => (stopped = true));
    await nextTurn();
    expect(stopped).toBe(false);

    finish(Result.fail("push service down"));
    await stopping;

    expect(await wasSent(deadlineIds[0])).toBe(false);
    await tick;
  });

  it("после stop() остальные дедлайны не обрабатываются, их шлёт следующий запуск", async () => {
    const { send, finish } = holdFirstSend();
    const tick = worker.tick(NOW);
    await nextTurn();

    const stopping = worker.stop();
    finish(Result.ok());
    await stopping;

    expect(await tick).toEqual({ sentCount: 1, checkedCount: 2 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(await wasSent(deadlineIds[1])).toBe(false);

    // Первый тик start() берёт текущее время, поэтому фиксируем его
    jest.useFakeTimers({ now: NOW, doNotFake: ["setImmediate", "nextTick"] });
    try {
      worker.start();
      await nextTurn();
      expect(await wasSent(deadlineIds[1])).toBe(true);
      expect(send).toHaveBeenCalledTimes(2);
      await worker.stop();
    } finally {
      jest.useRealTimers();
    }
  });
});
