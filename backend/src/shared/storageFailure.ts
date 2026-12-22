import { Result } from "./Result";
import { describeError } from "./describeError";

/**
 * Сбой хранилища (БД недоступна, ошибка SQL). Контроллер отвечает на него 500 без текста
 * (`respondWithError`), остальные ошибки use case — ошибки запроса с кодом 4xx.
 */
export const STORAGE_FAILURE = "Storage failure";

/** Причина остаётся в серверном логе, клиенту она не уходит. */
export function storageFailure<T>(operation: string, cause: unknown): Result<T> {
  console.error(`${operation}:`, describeError(cause));
  return Result.fail(STORAGE_FAILURE);
}

/**
 * Отказ репозитория: ожидаемые ошибки (`expected` — константы интерфейса репозитория) проходят как есть,
 * всё остальное — сбой хранилища.
 */
export function repositoryFailure<T>(operation: string, error: string | undefined, expected: readonly string[]): Result<T> {
  return error !== undefined && expected.includes(error) ? Result.fail(error) : storageFailure(operation, error);
}
