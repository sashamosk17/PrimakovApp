import { describeError } from "../../shared/describeError";

/**
 * Штатная остановка сервера (BE-226): пул БД закрывается последним, когда закончены
 * идущие тики воркеров, HTTP-запросы и записи аудита. Иначе действие совершено, а в журнале его нет.
 */

/** Меньше 10 секунд, после которых Docker (SIGKILL) и processErrorHandlers завершают процесс сами. */
const DEFAULT_TIMEOUT_MS = 8_000;
const TIMEOUT_EXIT_CODE = 1;
const IDLE_CHECK_INTERVAL_MS = 100;

interface StoppableWorker {
  stop(): Promise<void> | void;
}

export interface GracefulShutdownDeps {
  workers: StoppableWorker[];
  server: { close(callback: (error?: Error) => void): unknown; closeIdleConnections(): void; closeAllConnections(): void };
  waitForPendingAudits: () => Promise<void>;
  countPendingAudits: () => number;
  closePool: () => Promise<void>;
  exit?: (exitCode: number) => void;
  log?: (message: string, detail?: string) => void;
  timeoutMs?: number;
}

/** Повторный вызов не начинает остановку заново, но ненулевой код выхода учитывается. */
export function createGracefulShutdown(deps: GracefulShutdownDeps): (exitCode?: number) => Promise<void> {
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const log = deps.log ?? ((message: string, detail = "") => console.error(message, detail));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let finalCode = 0;
  let running: Promise<void> | undefined;

  /** Сбой одного шага не должен помешать остальным. */
  const attempt = async (step: string, action: () => Promise<void> | void): Promise<void> => {
    try {
      await action();
    } catch (error: unknown) {
      log(`Shutdown: ${step} failed:`, describeError(error));
    }
  };

  /** close() закрывает только простаивающие сейчас соединения: занятое keep-alive держало бы сервер и после ответа. */
  const closeServer = async (): Promise<void> => {
    const idleCheck = setInterval(() => deps.server.closeIdleConnections(), IDLE_CHECK_INTERVAL_MS);
    // Недосланный запрос не должен исчерпать весь срок; начатые изменения ждёт waitForPendingAudits
    const forceClose = setTimeout(() => deps.server.closeAllConnections(), timeoutMs / 2);
    try {
      await new Promise<void>((resolve, reject) => {
        deps.server.close((error) => (error ? reject(error) : resolve()));
      });
    } finally {
      clearInterval(idleCheck);
      clearTimeout(forceClose);
    }
  };

  const finishWork = async (): Promise<void> => {
    await Promise.all([
      ...deps.workers.map((worker) => attempt("stopping a worker", () => worker.stop())),
      attempt("closing the HTTP server", closeServer),
    ]);
    // После закрытия сервера: обработчик оборванного запроса ещё может работать
    await attempt("waiting for audit records", deps.waitForPendingAudits);
    await attempt("closing the database pool", deps.closePool);
  };

  const run = async (): Promise<void> => {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), timeoutMs);
    });
    const isTimedOut = await Promise.race([finishWork().then(() => false), timedOut]);
    clearTimeout(timer);

    if (isTimedOut) {
      log(`Shutdown did not finish in ${timeoutMs} ms, mutating requests or audit records still pending: ${deps.countPendingAudits()}`);
      finalCode = finalCode || TIMEOUT_EXIT_CODE;
    }
    exit(finalCode);
  };

  return (exitCode = 0) => {
    finalCode = finalCode || exitCode;
    running ??= run();
    return running;
  };
}
