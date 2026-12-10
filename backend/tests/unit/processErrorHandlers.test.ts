/**
 * BE-36: необработанные ошибки процесса логируются с контекстом
 * и ведут к корректному shutdown с ненулевым кодом.
 */
import { EventEmitter } from "events";
import {
  createProcessErrorHandlers,
  registerProcessErrorHandlers,
  FATAL_EXIT_CODE,
} from "../../src/infrastructure/config/processErrorHandlers";

function setup(shutdownImpl?: (code: number) => Promise<void> | void) {
  const logs: string[] = [];
  const shutdown = jest.fn(shutdownImpl ?? (() => undefined));
  const forceExit = jest.fn();
  const handlers = createProcessErrorHandlers({
    shutdown,
    forceExit,
    log: (message) => logs.push(message),
    forceExitTimeoutMs: 1000,
  });
  return { logs, shutdown, forceExit, handlers };
}

describe("processErrorHandlers", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("uncaughtException: логирует тип события, сообщение и стек, вызывает shutdown с ненулевым кодом", () => {
    const { logs, shutdown, handlers } = setup();
    const error = new Error("boom");

    handlers.onUncaughtException(error, "uncaughtException");

    expect(FATAL_EXIT_CODE).not.toBe(0);
    expect(shutdown).toHaveBeenCalledWith(FATAL_EXIT_CODE);
    const log = logs.join("\n");
    expect(log).toContain("uncaughtException");
    expect(log).toContain("boom");
    expect(log).toContain(error.stack!.split("\n")[1].trim());
  });

  it("unhandledRejection с Error: логирует стек и завершает процесс с ненулевым кодом", () => {
    const { logs, shutdown, handlers } = setup();

    handlers.onUnhandledRejection(new Error("db down"));

    expect(logs.join("\n")).toMatch(/unhandledRejection[\s\S]*db down/);
    expect(shutdown).toHaveBeenCalledWith(FATAL_EXIT_CODE);
  });

  it("unhandledRejection не с Error: причина попадает в лог", () => {
    const { logs, handlers } = setup();

    handlers.onUnhandledRejection({ code: "E42" });

    expect(logs.join("\n")).toContain("E42");
  });

  it("повторная ошибка во время shutdown только логируется, shutdown не вызывается второй раз", () => {
    const { logs, shutdown, handlers } = setup();

    handlers.onUncaughtException(new Error("first"), "uncaughtException");
    handlers.onUnhandledRejection(new Error("second"));

    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(logs.join("\n")).toContain("second");
  });

  it("если shutdown завис, процесс принудительно завершается по таймауту с ненулевым кодом", () => {
    const { forceExit, handlers } = setup(() => new Promise<void>(() => undefined));

    handlers.onUncaughtException(new Error("hang"), "uncaughtException");
    expect(forceExit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);

    expect(forceExit).toHaveBeenCalledWith(FATAL_EXIT_CODE);
  });

  it("если shutdown бросил исключение, ошибка логируется и процесс завершается с ненулевым кодом", async () => {
    const { logs, forceExit, handlers } = setup(() => {
      throw new Error("pool close failed");
    });

    handlers.onUncaughtException(new Error("boom"), "uncaughtException");
    await Promise.resolve();

    expect(forceExit).toHaveBeenCalledWith(FATAL_EXIT_CODE);
    expect(logs.join("\n")).toContain("pool close failed");
  });

  it("если shutdown вернул отклонённый промис, процесс завершается с ненулевым кодом", async () => {
    const { forceExit, handlers } = setup(() => Promise.reject(new Error("async fail")));

    handlers.onUncaughtException(new Error("boom"), "uncaughtException");
    await Promise.resolve();
    await Promise.resolve();

    expect(forceExit).toHaveBeenCalledWith(FATAL_EXIT_CODE);
  });

  it("registerProcessErrorHandlers подписывает оба события процесса", () => {
    const target = new EventEmitter();
    const shutdown = jest.fn();

    registerProcessErrorHandlers(target, { shutdown, forceExit: jest.fn(), log: () => undefined });
    target.emit("uncaughtException", new Error("x"), "uncaughtException");

    expect(target.listenerCount("uncaughtException")).toBe(1);
    expect(target.listenerCount("unhandledRejection")).toBe(1);
    expect(shutdown).toHaveBeenCalledWith(FATAL_EXIT_CODE);
  });
});
