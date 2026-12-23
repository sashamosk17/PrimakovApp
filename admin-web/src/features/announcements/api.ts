import { apiClient } from "../../api/client";
import type { Announcement } from "../../types";

export async function listAnnouncements(): Promise<Announcement[]> {
  const {data} = await apiClient.get("/announcements");
  if (data.status !== "success" || !Array.isArray(data.data)) throw new Error("Нет списка объявлений");
  return data.data;
}

export async function createAnnouncement(title: string, category: string, content: string) {
  const res = await apiClient.post("/admin/announcements", { title, category, content });
  if (res.status !== 201 || res.data?.status !== "success") {
    throw new Error("Сервер не подтвердил публикацию");
  }
}

export function removeAnnouncement(id: string) {
  return apiClient.delete("/admin/announcements/" + id);
}

export function updateAnnouncement(id: string, title: string, category: string, content: string) {
  return apiClient.put("/admin/announcements/" + id, { title, category, content });
}
