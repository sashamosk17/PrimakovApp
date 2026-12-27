import type { User } from "../../types";

export interface Assignee {
  id: string;
  name: string;
}

// Тот же набор ролей, что REQUEST_HANDLERS на сервере
const HANDLERS: readonly string[] = ["STAFF", "ADMIN", "SUPERADMIN"];

export const assignableStaff = (users: User[]): Assignee[] =>
  users
    .filter((u) => u.isActive && HANDLERS.includes(u.role))
    .map((u) => ({ id: u.id, name: `${u.lastName} ${u.firstName}`.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

type FetchPage = (role: string, page: number) => Promise<{ users: User[]; totalPages: number }>;

/** По ролям и постранично: среди всех учёток сотрудники не попали бы на первую страницу. */
export const loadAssignable = async (fetchPage: FetchPage): Promise<Assignee[]> => {
  const perRole = HANDLERS.map(async (role) => {
    const first = await fetchPage(role, 1);
    const users = [...first.users];
    for (let page = 2; page <= first.totalPages; page++) users.push(...(await fetchPage(role, page)).users);
    return users;
  });
  return assignableStaff((await Promise.all(perRole)).flat());
};
