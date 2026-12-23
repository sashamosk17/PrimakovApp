/** Глубже вложенные причины не печатаем; заодно это защита от зацикленных. */
const MAX_DEPTH = 3;

/** Класс 22 — ошибки данных: в их тексте Postgres приводит само значение, а в нём бывают ПДн (BE-239). */
const PG_DATA_ERROR = /^22[0-9A-Z]{3}$/;

function isPgDataError(error: Error): boolean {
  const { code } = error as Error & { code?: unknown };
  return typeof code === "string" && PG_DATA_ERROR.test(code);
}

/**
 * Текст ошибки для лога, без стека. У ошибок данных Postgres скрыто всё от первой кавычки до последней:
 * кавычки и переносы строк внутри значения Postgres не экранирует, поэтому границы точнее не найти.
 */
export function describeMessage(error: unknown): string {
  if (typeof error !== "object" || error === null) return String(error);
  if (!(error instanceof Error)) return "Non-Error object thrown";
  return isPgDataError(error) ? error.message.replace(/".*"/s, '"…"') : error.message;
}

/** Стек начинается с исходного текста ошибки, поэтому скрытое значение убираем и оттуда. */
function describeStack(error: Error): string {
  const message = describeMessage(error);
  const { stack } = error;
  if (!stack) return message;
  if (!isPgDataError(error)) return stack;
  const start = stack.indexOf(error.message);
  // Текст поменяли после создания ошибки: в стеке остался прежний, его не печатаем
  if (start === -1) return message;
  return stack.slice(0, start) + message + stack.slice(start + error.message.length);
}

/**
 * Причина сбоя для серверного лога: стек, `code`, `constraint`, `table` и так же вложенные `cause` и `errors`.
 * Остальные поля ошибки pg не пишем: в `detail` и `where` бывает строка таблицы с ПДн (BE-205, BE-231).
 * `console` печатает у объекта все поля, поэтому пойманная ошибка идёт в лог только через эту функцию
 * или `describeMessage`; прямую передачу в `console` запрещает ESLint.
 */
export function describeError(error: unknown, depth = 0): string {
  if (typeof error !== "object" || error === null) return String(error);
  const { code, constraint, table, cause, errors } = error as Record<string, unknown>;
  const fields = Object.entries({ code, constraint, table })
    .filter(([, value]) => typeof value === "string")
    .map(([name, value]) => `${name}=${String(value)}`);
  const text = error instanceof Error ? describeStack(error) : describeMessage(error);
  const own = fields.length > 0 ? `[${fields.join(", ")}] ${text}` : text;

  if (depth >= MAX_DEPTH) return own;
  const nested = [...(Array.isArray(errors) ? (errors as unknown[]) : []), ...(cause === undefined ? [] : [cause])];
  return [own, ...nested.map((item) => `Caused by: ${describeError(item, depth + 1)}`)].join("\n");
}
