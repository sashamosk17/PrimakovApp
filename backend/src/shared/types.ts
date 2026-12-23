export type Role = "STUDENT" | "TEACHER" | "STAFF" | "ADMIN" | "SUPERADMIN";

export type Permission =
  | "schedule:read"
  | "deadline:create"
  | "deadline:read"
  | "deadline:update:own"
  | "rating:create"
  | "rating:update:own"
  | "rating:read:all"
  | "review:read"
  | "review:read:own"
  | "rating:read:own"
  | "users:create"
  | "users:read:all"
  | "users:update"
  | "users:delete"
  | "analytics:read";

export interface AuthPayload {
  userId: string;
  email: string;
  role: Role;
  permissions: Permission[];
  /** Версия пароля (ms времени последней смены), см. sessionGuard. */
  pv?: number;
  /** id сессии (user_sessions), см. sessionGuard. Нет у токенов, выданных до BE-164. */
  jti?: string;
  /** Выставляется jsonwebtoken при подписи. */
  iat?: number;
}
