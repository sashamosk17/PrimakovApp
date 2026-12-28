import { apiClient } from "../../api/client";
import type { Announcement } from "../../types";
import type { Audience } from "./audience";

export async function listAnnouncements(): Promise<{ items: Announcement[]; classes: string[] }> {
  const {data} = await apiClient.get("/admin/announcements");
  if (data.status !== "success" || !Array.isArray(data.data)) throw new Error("Нет списка объявлений");
  return { items: data.data, classes: Array.isArray(data.classes) ? data.classes : [] };
}

/** Пустая строка стирает перевод. */
export type Translation = { titleEn: string; contentEn: string };

const body = (title: string, category: string, content: string, audience: Audience, english: Translation) => ({
  title, category, content, ...english,
  audienceRoles: audience.roles,
  audienceClasses: audience.classes,
  expiresOn: audience.expiresOn || null,
});

export async function createAnnouncement(title: string, category: string, content: string, audience: Audience, english: Translation) {
  const res = await apiClient.post("/admin/announcements", body(title, category, content, audience, english));
  if (res.status !== 201 || res.data?.status !== "success") {
    throw new Error("Сервер не подтвердил публикацию");
  }
}

export function removeAnnouncement(id: string) {
  return apiClient.delete("/admin/announcements/" + id);
}

export function updateAnnouncement(id: string, title: string, category: string, content: string, audience: Audience, english: Translation) {
  return apiClient.put("/admin/announcements/" + id, body(title, category, content, audience, english));
}
