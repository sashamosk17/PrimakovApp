import { randomUUID } from "crypto";
import { TOKEN_TTL_SECONDS } from "../../shared/constants";
import { describeDevice } from "../services/describeDevice";

/** Активность пишется в БД не чаще, чтобы не добавлять запись к каждому вызову API. */
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Сессия входа: id совпадает с `jti` выданного токена (BE-164). */
export class UserSession {
  constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly device: string,
    public readonly platform: string,
    public readonly createdAt: Date,
    public readonly lastActiveAt: Date,
    public readonly expiresAt: Date,
    public readonly revokedAt?: Date
  ) {}

  /** Новая сессия на срок жизни токена. */
  public static start(userId: string, userAgent: string | undefined, now: Date = new Date()): UserSession {
    const { device, platform } = describeDevice(userAgent);
    const expiresAt = new Date(now.getTime() + TOKEN_TTL_SECONDS * 1000);
    return new UserSession(randomUUID(), userId, device, platform, now, now, expiresAt);
  }

  public isActive(now: Date): boolean {
    return !this.revokedAt && this.expiresAt > now;
  }

  public needsTouch(now: Date): boolean {
    return now.getTime() - this.lastActiveAt.getTime() >= SESSION_TOUCH_INTERVAL_MS;
  }
}
