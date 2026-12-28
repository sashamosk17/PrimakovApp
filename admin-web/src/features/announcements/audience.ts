export interface Audience {
  roles: string[];
  classes: string[];
  /** `YYYY-MM-DD`, пустая строка — без срока. */
  expiresOn: string;
}

export const everyone: Audience = { roles: [], classes: [], expiresOn: "" };

const ROLE_NAMES: Record<string, { ru: string; en: string }> = {
  STUDENT: { ru: "Ученики", en: "Students" },
  TEACHER: { ru: "Учителя", en: "Teachers" },
  STAFF: { ru: "Сотрудники", en: "Staff" },
  ADMIN: { ru: "Администраторы", en: "Administrators" },
  SUPERADMIN: { ru: "Суперадминистраторы", en: "Super administrators" },
};

export const ROLES = Object.keys(ROLE_NAMES);

export const roleName = (role: string, language: string) =>
  ROLE_NAMES[role]?.[language === "en" ? "en" : "ru"] ?? role;

export function audienceSummary(roles: string[], classes: string[], language: string): string {
  const parts = [...roles.map((role) => roleName(role, language)), ...classes];
  if (parts.length) return parts.join(", ");
  return language === "en" ? "Everyone" : "Все";
}

/** Сегодняшний день школы: по нему сервер решает, истёк ли срок. */
export const schoolToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(new Date());

export const formatDay = (day: string) => day.split("-").reverse().join(".");
