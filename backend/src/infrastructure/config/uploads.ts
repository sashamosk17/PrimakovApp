import path from "path";

/**
 * https-адрес сервера, каким его видят приложения: из него строятся ссылки на загруженные файлы (BE-268).
 * Заголовку Host не верим. Не задан — undefined, значение некорректно — null (ошибку показывает validateEnvironment).
 */
export const parsePublicBaseUrl = (raw: string | undefined): string | null | undefined => {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return value.replace(/\/+$/, "");
  } catch {
    return null;
  }
};

export const getPublicBaseUrl = (): string | undefined => parsePublicBaseUrl(process.env.PUBLIC_BASE_URL) ?? undefined;

/** Каталог файлов музыки. По умолчанию `backend/uploads` (в образе — `/app/uploads`, том Docker). */
export const getStoryMusicDir = (): string =>
  path.join(process.env.UPLOADS_DIR || path.join(__dirname, "..", "..", "..", "uploads"), "stories");
