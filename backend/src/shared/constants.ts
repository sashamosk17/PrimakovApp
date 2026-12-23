import { Permission, Role } from "./types";

/** Срок токена и его сессии — 7 дней. */
export const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  STUDENT: [
    "schedule:read",
    "deadline:create",
    "deadline:read",
    "deadline:update:own",
    "rating:create"
  ],
  TEACHER: ["schedule:read", "review:read:own", "rating:read:own"],
  // BE-23: STAFF пока без прав; доступ к модулям выдаётся в BE-24a…e через requireRoles
  STAFF: [],
  ADMIN: [
    "schedule:read",
    "users:create",
    "users:read:all",
    "users:update",
    "users:delete",
    "analytics:read",
    "rating:read:all"
  ],
  SUPERADMIN: [
    "schedule:read",
    "users:create",
    "users:read:all",
    "users:update",
    "users:delete",
    "analytics:read",
    "rating:read:all"
  ]
};
