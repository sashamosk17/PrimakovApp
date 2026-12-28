import type { ImportApi } from "../components/ExcelImportDialog";
import { apiClient } from "./client";

// Сбои показывает сам диалог; тип файла сервер всё равно проверяет по содержимому
const upload = { headers: { "Content-Type": "application/octet-stream" }, timeout: 120000, silent: true };

export const storyImportApi: ImportApi = {
  template: async () =>
    (await apiClient.get("/stories/import/template", { responseType: "blob", silent: true })).data,
  preview: async (file) => (await apiClient.post("/stories/import/preview", file, upload)).data.data,
  confirm: async (file) => (await apiClient.post("/stories/import", file, upload)).data.data,
};
