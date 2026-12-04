import { Role } from "../../shared/types";

/** Кто запрашивает данные о пользователе. */
export interface Viewer {
  userId: string;
  role: Role;
}

/** Поля, которые видят только сам пользователь и администрация (VIS-01, docs/features.md §3.5). */
export interface PrivateContactFields {
  birthDate?: string;
  phone?: string;
  telegram?: string;
  vkId?: string;
  /** Флаг «день рождения сегодня» за год раскрывает день и месяц рождения. */
  isBirthdayToday?: boolean;
}

const PRIVILEGED_ROLES: readonly Role[] = ["ADMIN", "SUPERADMIN"];

export function isPrivilegedViewer(viewer: Viewer): boolean {
  return PRIVILEGED_ROLES.includes(viewer.role);
}

// Классный руководитель тоже должен видеть контакты своего класса — после ROLE-01 (назначения).
export function canSeePrivateContacts(viewer: Viewer, targetUserId: string): boolean {
  return viewer.userId === targetUserId || isPrivilegedViewer(viewer);
}

/** Возвращает копию без личных контактов, если зрителю они не положены. */
export function applyContactVisibility<T extends PrivateContactFields>(
  dto: T,
  viewer: Viewer,
  targetUserId: string
): T | Omit<T, keyof PrivateContactFields> {
  if (canSeePrivateContacts(viewer, targetUserId)) {
    return dto;
  }
  const { birthDate: _b, phone: _p, telegram: _t, vkId: _v, isBirthdayToday: _bd, ...publicFields } = dto;
  return publicFields;
}
