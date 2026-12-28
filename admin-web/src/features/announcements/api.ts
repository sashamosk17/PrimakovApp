import { apiClient } from "../../api/client";
import type { Announcement } from "../../types";
import type { Audience } from "./audience";

export async function listAnnouncements(): Promise<{ items: Announcement[]; classes: string[] }> {
  const {data} = await apiClient.get("/admin/announcements");
  if (data.status !== "success" || !Array.isArray(data.data)) throw new Error("Нет списка объявлений");
  return { items: data.data, classes: Array.isArray(data.classes) ? data.classes : [] };
}

const body = (title: string, category: string, content: string, audience: Audience) => ({
  title, category, content,
  audienceRoles: audience.roles,
  audienceClasses: audience.classes,
  expiresOn: audience.expiresOn || null,
});

export async function createAnnouncement(title: string, category: string, content: string, audience: Audience) {
  const res = await apiClient.post("/admin/announcements", body(title, category, content, audience));
  if (res.status !== 201 || res.data?.status !== "success") {
    throw new Error("Сервер не подтвердил публикацию");
  }
}

export function removeAnnouncement(id: string) {
  return apiClient.delete("/admin/announcements/" + id);
}

export function updateAnnouncement(id: string, title: string, category: string, content: string, audience: Audience) {
  return apiClient.put("/admin/announcements/" + id, body(title, category, content, audience));
}
