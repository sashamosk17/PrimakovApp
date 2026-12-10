/**
 * Обработчики необработанных ошибок процесса (BE-36).
 *
 * `uncaughtException` и `unhandledRejection` считаются фатальными: состояние
 * процесса после них не гарантировано, поэтому ошибка логируется с контекстом
 * (тип события, сообщение, стек), затем запускается штатный shutdown
 * с ненулевым кодом. Если shutdown завис или упал — процесс завершается
 * принудительно. Это сохраняет поведение Node по умолчанию (падение),
 * но добавляет лог и закрытие воркеров и пула БД.
 */

export const FATAL_EXIT_CODE = 1;
const DEFAULT_FORCE_EXIT_TIMEOUT_MS = 10_000;

export interface ProcessErrorHandlerDeps {
  shutdown: (exitCode: number) => Promise<void> | void;
  forceExit?: (exitCode: number) => void;
  log?: (message: string) => void;
  forceExitTimeoutMs?: number;
}

export interface ProcessErrorHandlers {
  onUncaughtException: (error: unknown, origin?: string) => void;
  onUnhandledRejection: (reason: unknown) => void;
}

type ProcessEventTarget = Pick<NodeJS.EventEmitter, "on">;

function formatValue(value: unknown): string {
  if (value instanceof Error) {
    return value.stack ?? `${value.name}: ${value.message}`;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function createProcessErrorHandlers(deps: ProcessErrorHandlerDeps): ProcessErrorHandlers {
  const log = deps.log ?? ((message: string) => console.error(message));
  const forceExit = deps.forceExit ?? ((code: number) => process.exit(code));
  const timeoutMs = deps.forceExitTimeoutMs ?? DEFAULT_FORCE_EXIT_TIMEOUT_MS;
  let shuttingDown = false;

  const fail = (event: string, value: unknown): void => {
    log(`[FATAL] ${event}: ${formatValue(value)}`);
    if (shuttingDown) {
      log(`[FATAL] ${event} during shutdown, shutdown already in progress`);
      return;
    }
    shuttingDown = true;

    const timer = setTimeout(() => {
      log(`[FATAL] shutdown did not finish in ${timeoutMs} ms, forcing exit`);
      forceExit(FATAL_EXIT_CODE);
    }, timeoutMs);
    timer.unref?.();

    const onShutdownError = (error: unknown): void => {
      clearTimeout(timer);
      log(`[FATAL] shutdown failed: ${formatValue(error)}`);
      forceExit(FATAL_EXIT_CODE);
    };

    try {
      Promise.resolve(deps.shutdown(FATAL_EXIT_CODE)).catch(onShutdownError);
    } catch (error: unknown) {
      onShutdownError(error);
    }
  };

  return {
    onUncaughtException: (error, origin = "uncaughtException") => fail(origin, error),
    onUnhandledRejection: (reason) => fail("unhandledRejection", reason),
  };
}

export function registerProcessErrorHandlers(
  target: ProcessEventTarget,
  deps: ProcessErrorHandlerDeps
): ProcessErrorHandlers {
  const handlers = createProcessErrorHandlers(deps);
  target.on("uncaughtException", handlers.onUncaughtException);
  target.on("unhandledRejection", handlers.onUnhandledRejection);
  return handlers;
}
