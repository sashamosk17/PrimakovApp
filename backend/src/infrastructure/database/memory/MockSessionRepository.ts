import { ISessionRepository, SessionAccount } from "../../../domain/repositories/ISessionRepository";
import { UserSession } from "../../../domain/entities/UserSession";
import { Result } from "../../../shared/Result";

/** Только для тестов: `main.ts` передаёт `PostgresSessionRepository`. */
export class MockSessionRepository implements ISessionRepository {
  private sessions: UserSession[] = [];

  async create(session: UserSession, _account?: SessionAccount): Promise<Result<void>> {
    this.sessions.push(session);
    return Result.ok();
  }

  async findActiveByUserId(userId: string, now: Date): Promise<Result<UserSession[]>> {
    const active = this.sessions.filter((s) => s.userId === userId && s.isActive(now));
    return Result.ok(active.sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime()));
  }

  async revoke(userId: string, sessionId: string, now: Date): Promise<Result<boolean>> {
    const session = this.sessions.find((s) => s.id === sessionId && s.userId === userId && s.isActive(now));
    if (session) this.change(session, { revokedAt: now });
    return Result.ok(session !== undefined);
  }

  async touch(sessionId: string, now: Date): Promise<Result<void>> {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (session?.needsTouch(now)) this.change(session, { lastActiveAt: now });
    return Result.ok();
  }

  async countActiveUsersSince(since: Date): Promise<Result<number>> {
    return Result.ok(new Set(this.sessions.filter((s) => s.lastActiveAt >= since).map((s) => s.userId)).size);
  }

  async deleteInactive(now: Date): Promise<Result<number>> {
    const before = this.sessions.length;
    this.sessions = this.sessions.filter((s) => s.isActive(now));
    return Result.ok(before - this.sessions.length);
  }

  /** Для MockUserRepository: чтение вместе с учёткой. */
  findOwn(userId: string, sessionId: string): UserSession | null {
    return this.sessions.find((s) => s.id === sessionId && s.userId === userId) ?? null;
  }

  /** Для MockUserRepository: закрыть все сессии пользователя. */
  endAll(userId: string): void {
    this.sessions.filter((s) => s.userId === userId && !s.revokedAt).forEach((s) => this.change(s, { revokedAt: new Date() }));
  }

  private change(session: UserSession, changes: { lastActiveAt?: Date; revokedAt?: Date }): void {
    const { id, userId, device, platform, createdAt, expiresAt } = session;
    const lastActiveAt = changes.lastActiveAt ?? session.lastActiveAt;
    const updated = new UserSession(id, userId, device, platform, createdAt, lastActiveAt, expiresAt, changes.revokedAt ?? session.revokedAt);
    this.sessions = this.sessions.map((s) => (s.id === id ? updated : s));
  }
}
