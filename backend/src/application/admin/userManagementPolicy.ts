import { Role } from "../../shared/types";

export const ACCOUNT_MANAGEMENT_FORBIDDEN = "Only a superadmin can manage administrator accounts";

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

/** Изменять, блокировать или удалять учётку: учётки ADMIN/SUPERADMIN — только SUPERADMIN. */
export function canManageAccount(actor: Actor, targetRole: Role): boolean {
  return actor.role === "SUPERADMIN" || !isPrivileged(targetRole);
}
