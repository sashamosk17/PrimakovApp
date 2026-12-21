import type { User } from "../../types";

interface UsersPage {
  users: User[];
  page: number;
  total: number;
  totalPages: number;
}

export function parsePage(value: unknown): UsersPage {
  const page = value as UsersPage;
  if (!Array.isArray(page?.users) ||
      ![page.page, page.total, page.totalPages].every(n => Number.isSafeInteger(n) && n >= 0) ||
      page.page < 1 || !page.users.every(u => u && typeof u.isActive === "boolean" &&
        (u.groupName == null || typeof u.groupName === "string") &&
        [u.id, u.firstName, u.lastName, u.email, u.role].every(v => typeof v === "string"))) {
    throw new Error("Некорректный ответ списка пользователей");
  }
  return page;
}

export function csvRow(values: (string | boolean)[]) {
  return values.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",");
}
