import { Pool, PoolClient, QueryResultRow } from "pg";
import { SESSION_TOUCH_INTERVAL_MS, UserSession } from "../../../domain/entities/UserSession";
import {
  ISessionRepository,
  MAX_ACTIVE_SESSIONS,
  SESSION_ACCOUNT_CHANGED,
  SessionAccount,
} from "../../../domain/repositories/ISessionRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";
import { inTransaction } from "./inTransaction";
import { isUuid } from "../../../shared/utils/isUuid";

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
 * Создаёт сессию только активной учётке, у которой не сменились пароль и роль из `account`; иначе — false. Блокировка строки ждёт параллельную блокировку
 * учётки или удаление: иначе сессия появилась бы после закрытия остальных и ожила бы при разблокировке.
 * NO KEY UPDATE, а не SHARE: параллельные входы идут по очереди, и предел сессий считается верно.
 */
export async function insertSession(
  client: PoolClient,
  session: UserSession,
  account?: SessionAccount
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO user_sessions (id, user_id, device, platform, created_at, last_active, expires_at)
     SELECT $1::uuid, u.id, $3, $4, $5::timestamptz, $6::timestamptz, $7::timestamptz
     FROM users u
     WHERE u.id = $2 AND u.is_active AND u.deleted_at IS NULL
       AND ($8::text IS NULL OR u.password_hash = $8)
       AND ($9::text IS NULL OR u.role::text = $9)
     FOR NO KEY UPDATE OF u`,
    [
      session.id,
      session.userId,
      session.device,
      session.platform,
      session.createdAt,
      session.lastActiveAt,
      session.expiresAt,
      account?.passwordHash ?? null,
      account?.role ?? null,
    ]
  );
  if (result.rowCount !== 1) return false;
  // Вход — тоже активность дня (BE-297): до следующей записи touch пройдёт SESSION_TOUCH_INTERVAL_MS
  await client.query(
    `INSERT INTO user_activity_days (user_id, day) VALUES ($1, ($2::timestamptz AT TIME ZONE 'Europe/Moscow')::date)
     ON CONFLICT DO NOTHING`,
    [session.userId, session.lastActiveAt]
  );
  return true;
}

/** Закрывает самые давние сессии сверх предела; только что созданная остаётся. */
async function endExcessSessions(client: PoolClient, { id, userId, createdAt }: UserSession): Promise<void> {
  await client.query(
    `UPDATE user_sessions SET revoked_at = NOW()
     WHERE id IN (
       SELECT id FROM user_sessions
       WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL AND expires_at > $3
       ORDER BY last_active DESC, id
       OFFSET $4
     )`,
    [userId, id, createdAt, MAX_ACTIVE_SESSIONS - 1]
  );
}

/** Закрывает все сессии пользователя — в транзакции, которая меняет учётку. */
export async function endUserSessions(client: PoolClient, userId: string): Promise<void> {
  await client.query("UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
}

export class PostgresSessionRepository implements ISessionRepository {
  constructor(private readonly pool: Pool) {}

  async create(session: UserSession, account?: SessionAccount): Promise<Result<void>> {
    return inTransaction(this.pool, "Failed to create session", async (client) => {
      if (!(await insertSession(client, session, account))) return Result.fail(SESSION_ACCOUNT_CHANGED);
      await endExcessSessions(client, session);
      return Result.ok();
    });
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
      await this.pool.query(
        `WITH touched AS (UPDATE user_sessions SET last_active = $2 WHERE id = $1 AND last_active <= $3 RETURNING user_id)
         INSERT INTO user_activity_days (user_id, day)
         SELECT user_id, ($2::timestamptz AT TIME ZONE 'Europe/Moscow')::date FROM touched
         ON CONFLICT DO NOTHING`,
        [sessionId, now, new Date(now.getTime() - SESSION_TOUCH_INTERVAL_MS)]
      );
      return Result.ok();
    } catch (error) {
      return this.failure("Failed to update session activity", error);
    }
  }

  async countActiveUsersSince(since: Date): Promise<Result<number>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT count(DISTINCT s.user_id)::int AS count
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.last_active >= $1 AND u.is_active AND u.deleted_at IS NULL`,
        [since]
      );
      return Result.ok(rows[0].count);
    } catch (error) {
      return this.failure("Failed to count active users", error);
    }
  }

  async deleteInactive(now: Date): Promise<Result<number>> {
    try {
      // SKIP LOCKED: очистка не ждёт транзакцию, закрывающую сессии, и не попадает с ней в deadlock
      const result = await this.pool.query(
        `DELETE FROM user_sessions WHERE id IN (
           SELECT id FROM user_sessions WHERE revoked_at IS NOT NULL OR expires_at <= $1 FOR UPDATE SKIP LOCKED
         )`,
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
