import { Role } from "../../shared/types";

/** Кто запрашивает данные о пользователе. */
export interface Viewer {
  userId: string;
  role: Role;
}

/** Чьи данные запрашивают и что он разрешил показывать (BE-307). */
export interface ContactOwner {
  id: string;
  showPhone: boolean;
  showTelegram: boolean;
}

/**
 * Поля, которые всегда видят сам пользователь и администрация (VIS-01, docs/features.md §3.5).
 * Остальным вошедшим — только телефон и Telegram, и лишь если владелец их открыл (BE-307).
 */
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

/** Возвращает копию без личных контактов, которые зрителю не положены. */
export function applyContactVisibility<T extends PrivateContactFields>(
  dto: T,
  viewer: Viewer,
  owner: ContactOwner
): Omit<T, keyof PrivateContactFields> & PrivateContactFields {
  if (canSeePrivateContacts(viewer, owner.id)) {
    return dto;
  }
  const { birthDate: _b, phone, telegram, vkId: _v, isBirthdayToday: _bd, ...publicFields } = dto;
  return {
    ...publicFields,
    ...(owner.showPhone && { phone }),
    ...(owner.showTelegram && { telegram }),
  };
}
