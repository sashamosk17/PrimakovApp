import { Role } from "../../shared/types";

/** Кто обрабатывает заявки: видит любую и меняет её статус. Назначение исполнителем права не даёт (BE-187). */
export const REQUEST_HANDLERS: readonly Role[] = ["STAFF", "ADMIN", "SUPERADMIN"];

export const isRequestHandler = (role: Role): boolean => REQUEST_HANDLERS.includes(role);
