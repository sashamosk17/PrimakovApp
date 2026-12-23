import { Role } from "../../shared/types";

export const ACCOUNT_MANAGEMENT_FORBIDDEN = "Only a superadmin can manage administrator accounts";
export const SELF_ACCOUNT_FORBIDDEN = "You cannot delete, block or change the role of your own account";

/** Признак пансиона бывает только у ученика (BE-259). */
export const BOARDING_STUDENT_ONLY = "Only a student can live in boarding";

/** Кто выполняет действие в админке (из JWT). */
export interface Actor {
  userId: string;
  role: Role;
}

const PRIVILEGED_ROLES: readonly Role[] = ["ADMIN", "SUPERADMIN"];

const isPrivileged = (role: Role): boolean => PRIVILEGED_ROLES.includes(role);

/** Выдать роль (при создании или смене роли): ADMIN выдаёт только непривилегированные роли. */
export function canAssignRole(actor: Actor, role: Role): boolean {
  return actor.role === "SUPERADMIN" || !isPrivileged(role);
}

/** Своя учётка: удалять, блокировать и менять себе роль нельзя (BE-136), данные профиля — можно. */
export function isOwnAccount(actor: Actor, targetId: string): boolean {
  return actor.userId === targetId;
}

/** Изменять, блокировать или удалять учётку: учётки ADMIN/SUPERADMIN — только SUPERADMIN. */
export function canManageAccount(actor: Actor, targetRole: Role): boolean {
  return actor.role === "SUPERADMIN" || !isPrivileged(targetRole);
}
