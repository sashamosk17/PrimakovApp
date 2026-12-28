import { apiClient } from "./client";

/** Файл ответа приходит как Blob, и текст ошибки тоже. */
async function errorCode(error: unknown): Promise<string | undefined> {
  const data = (error as { response?: { data?: unknown } }).response?.data;
  if (!(data instanceof Blob)) return undefined;
  try {
    return JSON.parse(await data.text()).error?.code;
  } catch {
    return undefined;
  }
}

/** Скачивает Excel с сервера. «too-large» — под фильтры попало больше, чем помещается в файл. */
export async function downloadXlsx(
  url: string,
  params: object,
  fileName: string
): Promise<{ ok: true } | { ok: false; tooLarge: boolean; error: unknown }> {
  try {
    const { data } = await apiClient.get(url, { params, responseType: "blob", silent: true });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(data);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
    return { ok: true };
  } catch (error) {
    return { ok: false, tooLarge: (await errorCode(error)) === "EXPORT_TOO_LARGE", error };
  }
}
