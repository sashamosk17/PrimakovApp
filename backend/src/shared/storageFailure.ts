import { Result } from "./Result";

/**
 * Сбой хранилища (БД недоступна, ошибка SQL). Контроллер отвечает на него 500 без текста
 * (`respondWithError`), остальные ошибки use case — ошибки запроса с кодом 4xx.
 */
export const STORAGE_FAILURE = "Storage failure";

/**
 * Причина сбоя для серверного лога: стек и `code`, `constraint`, `table`. Остальные поля ошибки pg не пишем:
 * в `detail` и `where` бывает строка таблицы с ПДн (BE-205).
 */
function describeCause(cause: unknown): string {
  if (typeof cause !== "object" || cause === null) return String(cause);
  const { code, constraint, table } = cause as Record<string, unknown>;
  const fields = Object.entries({ code, constraint, table })
    .filter(([, value]) => typeof value === "string")
    .map(([name, value]) => `${name}=${String(value)}`);
  const text = cause instanceof Error ? cause.stack ?? cause.message : "Non-Error object thrown";
  return fields.length > 0 ? `[${fields.join(", ")}] ${text}` : text;
}

/** Причина остаётся в серверном логе, клиенту она не уходит. */
export function storageFailure<T>(operation: string, cause: unknown): Result<T> {
  console.error(`${operation}:`, describeCause(cause));
  return Result.fail(STORAGE_FAILURE);
}

/**
 * Отказ репозитория: ожидаемые ошибки (`expected` — константы интерфейса репозитория) проходят как есть,
 * всё остальное — сбой хранилища.
 */
export function repositoryFailure<T>(operation: string, error: string | undefined, expected: readonly string[]): Result<T> {
  return error !== undefined && expected.includes(error) ? Result.fail(error) : storageFailure(operation, error);
}
