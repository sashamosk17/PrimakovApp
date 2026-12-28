import type { ImportApi } from "../components/ExcelImportDialog";
import { apiClient } from "./client";

// Сбои показывает сам диалог; тип файла сервер всё равно проверяет по содержимому
const upload = { headers: { "Content-Type": "application/octet-stream" }, timeout: 120000, silent: true };

/** Импорт из Excel раздела `base`: шаблон, предпросмотр, подтверждение. */
const importApi = (base: string): ImportApi => ({
  template: async () =>
    (await apiClient.get(`${base}/import/template`, { responseType: "blob", silent: true })).data,
  preview: async (file) => (await apiClient.post(`${base}/import/preview`, file, upload)).data.data,
  confirm: async (file) => (await apiClient.post(`${base}/import`, file, upload)).data.data,
});

export const storyImportApi = importApi("/stories");
export const quoteImportApi = importApi("/quotes");
export const houseImportApi = importApi("/houses");
export const menuImportApi = importApi("/admin/canteen");
