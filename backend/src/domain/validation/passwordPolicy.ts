import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt учитывает только первые 72 байта UTF-8 — длиннее пароль молча обрезался бы. */
export const PASSWORD_MAX_BYTES = 72;

/** Политика паролей корпоративных учёток (ACC-01). */
export const passwordPolicySchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((p) => Buffer.byteLength(p, "utf8") <= PASSWORD_MAX_BYTES, `Password must be at most ${PASSWORD_MAX_BYTES} bytes`)
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[0-9]/, "Password must contain a number");
