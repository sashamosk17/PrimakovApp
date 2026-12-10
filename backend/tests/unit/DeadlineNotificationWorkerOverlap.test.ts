import { DeadlineNotificationWorker } from "../../src/application/deadline/DeadlineNotificationWorker";
import { ProcessDeadlineNotificationsUseCase } from "../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { Result } from "../../src/shared/Result";

type ExecuteResult = Awaited<ReturnType<ProcessDeadlineNotificationsUseCase["execute"]>>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function workerWith(execute: jest.Mock) {
  const useCase = { execute } as unknown as ProcessDeadlineNotificationsUseCase;
  return new DeadlineNotificationWorker(useCase, 60_000);
}

describe("DeadlineNotificationWorker: защита от перекрытия тиков", () => {
  const referenceTime = new Date("2026-11-02T12:00:00.000Z");

  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("параллельный вызов tick() выполняет use case один раз", async () => {
    const pending = deferred<ExecuteResult>();
    const execute = jest.fn().mockReturnValue(pending.promise);
    const worker = workerWith(execute);

    const first = worker.tick(referenceTime);
    const second = worker.tick(referenceTime);
    pending.resolve(Result.ok({ sentCount: 2, checkedCount: 5, notifications: [] }));

    expect(await first).toEqual({ sentCount: 2, checkedCount: 5 });
    expect(await second).toEqual({ sentCount: 0, checkedCount: 0 });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("после завершения тика следующий tick() снова выполняется", async () => {
    const execute = jest.fn().mockResolvedValue(Result.ok({ sentCount: 0, checkedCount: 1, notifications: [] }));
    const worker = workerWith(execute);

    await worker.tick(referenceTime);
    await worker.tick(referenceTime);

    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("исключение в use case снимает блокировку тика", async () => {
    const execute = jest
      .fn()
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce(Result.ok({ sentCount: 1, checkedCount: 1, notifications: [] }));
    const worker = workerWith(execute);

    expect(await worker.tick(referenceTime)).toEqual({ sentCount: 0, checkedCount: 0 });
    expect(await worker.tick(referenceTime)).toEqual({ sentCount: 1, checkedCount: 1 });
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
