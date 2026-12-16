/**
 * Текст пойманной ошибки: в `catch` значение имеет тип `unknown`.
 * `undefined`, если текста нет, — вызывающий подставляет свой запасной.
 */
export function errorMessage(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("message" in error)) return undefined;
  return typeof error.message === "string" ? error.message : undefined;
}
