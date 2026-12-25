/**
 * Единственное место, откуда панель пишет в консоль (FL-39).
 * Ошибка axios несёт в себе токен из заголовков, параметры и тело ответа, поэтому объект и текст ошибки
 * не выводим: только раздел, тип сбоя и код ответа. Прямой `console` запрещает правило `no-console`.
 */
export function describeFailure(error: unknown): string {
  if (typeof error !== "object" || error === null) return "unknown";
  const { name, code, response } = error as { name?: unknown; code?: unknown; response?: { status?: unknown } };
  const parts = [typeof name === "string" ? name : "Error"];
  if (typeof code === "string") parts.push(code);
  if (typeof response?.status === "number") parts.push(String(response.status));
  return parts.join(" ");
}

/** `where` — имена компонентов React, данных в них нет. */
export function logFailure(area: string, error: unknown, where = ""): void {
  console.warn(`[${area}] ${describeFailure(error)}${where}`);
}
