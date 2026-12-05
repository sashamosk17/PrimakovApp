/**
 * Единый разбор заголовка Authorization для authMiddleware и sessionGuard.
 * Принимается только схема Bearer (регистр не важен) ровно с одним токеном —
 * иначе проверки сессии и аутентификации могли бы по-разному понять один и тот же заголовок.
 */
export function extractBearerToken(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") return undefined;
  return parts[1];
}
