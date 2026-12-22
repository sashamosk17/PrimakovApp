/** Глубже вложенные причины не печатаем; заодно это защита от зацикленных. */
const MAX_DEPTH = 3;

/**
 * Причина сбоя для серверного лога: стек, `code`, `constraint`, `table` и так же вложенные `cause` и `errors`.
 * Остальные поля ошибки pg не пишем: в `detail` и `where` бывает строка таблицы с ПДн (BE-205, BE-231).
 * `console` печатает у объекта все поля, поэтому пойманная ошибка идёт в лог только через эту функцию;
 * прямую передачу в `console` запрещает ESLint.
 */
export function describeError(error: unknown, depth = 0): string {
  if (typeof error !== "object" || error === null) return String(error);
  const { code, constraint, table, cause, errors } = error as Record<string, unknown>;
  const fields = Object.entries({ code, constraint, table })
    .filter(([, value]) => typeof value === "string")
    .map(([name, value]) => `${name}=${String(value)}`);
  const text = error instanceof Error ? error.stack ?? error.message : "Non-Error object thrown";
  const own = fields.length > 0 ? `[${fields.join(", ")}] ${text}` : text;

  if (depth >= MAX_DEPTH) return own;
  const nested = [...(Array.isArray(errors) ? (errors as unknown[]) : []), ...(cause === undefined ? [] : [cause])];
  return [own, ...nested.map((item) => `Caused by: ${describeError(item, depth + 1)}`)].join("\n");
}
