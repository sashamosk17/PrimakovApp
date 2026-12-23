import { Pool, PoolClient, QueryResultRow } from "pg";
import { SESSION_TOUCH_INTERVAL_MS, UserSession } from "../../../domain/entities/UserSession";
import { ISessionRepository, SESSION_ACCOUNT_INACTIVE } from "../../../domain/repositories/ISessionRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";
import { isUuid } from "./isUuid";

/** Столбцы сессии с префиксом: так же их читает PostgresUserRepository вместе с учёткой. */
export const SESSION_COLUMNS = `s.id AS session_id, s.user_id AS session_user_id, s.device AS session_device,
  s.platform AS session_platform, s.created_at AS session_created_at, s.last_active AS session_last_active,
  s.expires_at AS session_expires_at, s.revoked_at AS session_revoked_at`;

export function mapRowToSession(row: QueryResultRow): UserSession {
  return new UserSession(
    row.session_id,
    row.session_user_id,
    row.session_device,
    row.session_platform,
    row.session_created_at,
    row.session_last_active,
    row.session_expires_at,
    row.session_revoked_at ?? undefined
  );
}

/**
 * Создаёт сессию только активной учётке; false — учётка неактивна. FOR SHARE ждёт параллельную блокировку
 * или удаление: иначе сессия появилась бы после закрытия остальных и ожила бы при разблокировке.
 */
export async function insertSession(db: Pool | PoolClient, session: UserSession): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO user_sessions (id, user_id, device, platform, created_at, last_active, expires_at)
     SELECT $1::uuid, u.id, $3, $4, $5::timestamptz, $6::timestamptz, $7::timestamptz
     FROM users u
     WHERE u.id = $2 AND u.is_active AND u.deleted_at IS NULL
     FOR SHARE OF u`,
    [session.id, session.userId, session.device, session.platform, session.createdAt, session.lastActiveAt, session.expiresAt]
  );
  return result.rowCount === 1;
}

/** Закрывает все сессии пользователя — в транзакции, которая меняет учётку. */
export async function endUserSessions(client: PoolClient, userId: string): Promise<void> {
  await client.query("UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
}

export class PostgresSessionRepository implements ISessionRepository {
  constructor(private readonly pool: Pool) {}

  async create(session: UserSession): Promise<Result<void>> {
    try {
      return (await insertSession(this.pool, session)) ? Result.ok() : Result.fail(SESSION_ACCOUNT_INACTIVE);
    } catch (error) {
      return this.failure("Failed to create session", error);
    }
  }

  async findActiveByUserId(userId: string, now: Date): Promise<Result<UserSession[]>> {
    if (!isUuid(userId)) return Result.ok([]);
    try {
      const { rows } = await this.pool.query(
        `SELECT ${SESSION_COLUMNS} FROM user_sessions s
         WHERE s.user_id = $1 AND s.revoked_at IS NULL AND s.expires_at > $2
         ORDER BY s.last_active DESC, s.id`,
        [userId, now]
      );
      return Result.ok(rows.map(mapRowToSession));
    } catch (error) {
      return this.failure("Failed to find sessions", error);
    }
  }

  async revoke(userId: string, sessionId: string, now: Date): Promise<Result<boolean>> {
    if (!isUuid(userId) || !isUuid(sessionId)) return Result.ok(false);
    try {
      const result = await this.pool.query(
        `UPDATE user_sessions SET revoked_at = $3
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > $3`,
        [sessionId, userId, now]
      );
      return Result.ok(result.rowCount === 1);
    } catch (error) {
      return this.failure("Failed to revoke session", error);
    }
  }

  async touch(sessionId: string, now: Date): Promise<Result<void>> {
    try {
      // Условие в SQL: из параллельных запросов одной сессии пишет только первый
      await this.pool.query("UPDATE user_sessions SET last_active = $2 WHERE id = $1 AND last_active <= $3", [
        sessionId,
        now,
        new Date(now.getTime() - SESSION_TOUCH_INTERVAL_MS),
      ]);
      return Result.ok();
    } catch (error) {
      return this.failure("Failed to update session activity", error);
    }
  }

  async deleteInactive(now: Date): Promise<Result<number>> {
    try {
      const result = await this.pool.query(
        "DELETE FROM user_sessions WHERE revoked_at IS NOT NULL OR expires_at <= $1",
        [now]
      );
      return Result.ok(result.rowCount ?? 0);
    } catch (error) {
      return this.failure("Failed to delete inactive sessions", error);
    }
  }

  private failure<T>(message: string, error: unknown): Result<T> {
    console.error(`${message}:`, describeError(error));
    return Result.fail(message);
  }
}
