/** Разделы API пишутся строчными латинскими буквами; остальное (id, дата, почта, имя, код) — это значение. */
const SECTION = /^[a-z][a-z-]*$/;

/** Путь запроса для общего журнала: виден раздел, но не чьи это данные (FL-39). */
export const maskPath = (path: string): string =>
  path
    .split("/")
    .map((part) => (part === "" || SECTION.test(part) ? part : ":id"))
    .join("/");
