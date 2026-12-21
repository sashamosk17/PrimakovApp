import { canSignIn } from "../access.ts";

export interface SessionProfile {
  role: string;
  firstName: string;
  lastName: string;
  email?: string;
  mustChangePassword?: boolean;
}

function isProfile(value: unknown): value is SessionProfile {
  const profile = value as Partial<SessionProfile>;
  return canSignIn(profile?.role) && typeof profile.firstName === "string" &&
    typeof profile.lastName === "string" &&
    (profile.email === undefined || typeof profile.email === "string") &&
    (profile.mustChangePassword === undefined || typeof profile.mustChangePassword === "boolean");
}

export function parseProfile(raw: string | null): SessionProfile | null {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return isProfile(value) && !value.mustChangePassword ? value : null;
  } catch {
    return null;
  }
}

export function parseLogin(value: unknown) {
  const login = value as {user?: unknown; token?: unknown};
  if (!isProfile(login?.user) || typeof login.token !== "string" || !login.token.trim()) {
    throw new Error("Проверьте права доступа и повторите вход");
  }
  return { user: login.user, token: login.token };
}

export function endpoint(url: string | undefined, dev: boolean) {
  if (!url) return dev ? "http://127.0.0.1:13000/api" : "/api";
  if (url === "/api" || new URL(url).protocol === "https:") return url;
  if (dev && ["localhost", "127.0.0.1"].includes(new URL(url).hostname)) return url;
  throw new Error("VITE_API_URL requires HTTPS");
}

export function endSession() {
  for (const key of ["primakov_admin_token", "primakov_admin_user", "primakov_demo_mode"]) {
    localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event("primakov:logout"));
}
