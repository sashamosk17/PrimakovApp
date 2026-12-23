/**
 * PostgreSQL implementation of IUserRepository
 *
 * Handles user persistence with PostgreSQL database.
 * Maps between database rows and User domain entities.
 */

import { Pool, PoolClient, QueryResultRow } from "pg";
import { User } from "../../../domain/entities/User";
import {
  IUserRepository,
  OwnPasswordChange,
  UserChanges,
  UserFilter,
  UserWithSession,
  PaginatedUsers,
  LAST_SUPERADMIN,
  USER_EMAIL_TAKEN,
  USER_NOT_FOUND,
  USER_PASSWORD_CHANGED,
  USER_ROLE_CHANGED,
} from "../../../domain/repositories/IUserRepository";
import { Result } from "../../../shared/Result";
import { Email } from "../../../domain/value-objects/Email";
import { Password } from "../../../domain/value-objects/Password";
import { Role } from "../../../shared/types";
import { normalizedNameSql } from "../normalizedName";
import { isUuid } from "./isUuid";
import { anonymiseUserRecords } from "./anonymiseUserRecords";
import { endUserSessions, insertSession, mapRowToSession, SESSION_COLUMNS } from "./PostgresSessionRepository";
import { isUniqueViolation } from "./pgErrors";
import { describeError } from "../../../shared/describeError";

/**
 * DATE без зоны: pg отдаёт его как Date на локальную полночь, поэтому берём локальные компоненты.
 * toISOString() перевёл бы в UTC и при зоне восточнее UTC сдвинул бы дату на день назад.
 */
export function formatDateColumn(value: Date | string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

/**
 * Ключ pg_advisory_xact_lock: операции, которые могут убрать активного SUPERADMIN, идут по одной,
 * иначе два параллельных запроса увидели бы друг друга активными и убрали бы обоих (BE-136).
 */
const SUPERADMIN_GUARD_LOCK_KEY = 136_001;

/** Столбцы users для полей UserChanges: в SQL попадают только эти имена, значения — параметрами. */
const UPDATE_COLUMNS: Record<keyof UserChanges, string> = {
  email: "email",
  firstName: "first_name",
  lastName: "last_name",
  role: "role",
  isActive: "is_active",
  groupName: "group_name",
  birthDate: "birth_date",
  phone: "phone",
  telegram: "telegram",
  avatarUrl: "avatar_url",
  twoFactorEnabled: "two_factor_enabled",
};

export class PostgresUserRepository implements IUserRepository {
  constructor(private readonly pool: Pool) { }

  async findById(id: string): Promise<Result<User | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const query = `
        SELECT id, email, password_hash, first_name, last_name, role, group_name,
               birth_date, phone, telegram,
               must_change_password, password_changed_at, temp_password_expires_at,
               is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at
        FROM users
        WHERE id = $1 AND deleted_at IS NULL
      `;

      const result = await this.pool.query(query, [id]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const user = this.mapRowToUser(result.rows[0]);
      return Result.ok(user);
    } catch (error) {
      console.error("Error finding user by id:", describeError(error));
      return Result.fail("Failed to find user");
    }
  }

  async findByIdWithSession(id: string, sessionId: string): Promise<Result<UserWithSession | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const { rows } = await this.pool.query(
        `SELECT u.id, u.email, u.password_hash, u.first_name, u.last_name, u.role, u.group_name,
                u.birth_date, u.phone, u.telegram,
                u.must_change_password, u.password_changed_at, u.temp_password_expires_at,
                u.is_active, u.vk_id, u.avatar_url, u.two_factor_enabled, u.created_at, u.updated_at,
                ${SESSION_COLUMNS}
         FROM users u
         LEFT JOIN user_sessions s ON s.id = $2 AND s.user_id = u.id
         WHERE u.id = $1 AND u.deleted_at IS NULL`,
        [id, isUuid(sessionId) ? sessionId : null]
      );
      if (rows.length === 0) return Result.ok(null);
      return Result.ok({ user: this.mapRowToUser(rows[0]), session: rows[0].session_id ? mapRowToSession(rows[0]) : null });
    } catch (error) {
      console.error("Error finding user with session:", describeError(error));
      return Result.fail("Failed to find user");
    }
  }

  async findByEmail(email: string): Promise<Result<User | null>> {
    try {
      const query = `
        SELECT id, email, password_hash, first_name, last_name, role, group_name,
               birth_date, phone, telegram,
               must_change_password, password_changed_at, temp_password_expires_at,
               is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at
        FROM users
        WHERE email = $1 AND deleted_at IS NULL
      `;

      const result = await this.pool.query(query, [email.toLowerCase()]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const user = this.mapRowToUser(result.rows[0]);
      return Result.ok(user);
    } catch (error) {
      console.error("Error finding user by email:", describeError(error));
      return Result.fail("Failed to find user");
    }
  }

  async findByRole(role: Role): Promise<Result<User[]>> {
    try {
      const query = `
        SELECT id, email, password_hash, first_name, last_name, role, group_name,
               birth_date, phone, telegram,
               must_change_password, password_changed_at, temp_password_expires_at,
               is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at
        FROM users
        WHERE role = $1 AND is_active = true AND deleted_at IS NULL
        ORDER BY last_name, first_name
      `;

      const result = await this.pool.query(query, [role]);
      const users = result.rows.map(row => this.mapRowToUser(row));

      return Result.ok(users);
    } catch (error) {
      console.error("Error finding users by role:", describeError(error));
      return Result.fail("Failed to find users by role");
    }
  }

  async findClassStudentIds(groupName: string): Promise<Result<string[]>> {
    try {
      // Условие <> '': класс без букв и цифр совпал бы с учениками без класса
      const { rows } = await this.pool.query(
        `SELECT id FROM users
         WHERE role = 'STUDENT' AND is_active AND deleted_at IS NULL
           AND ${normalizedNameSql("group_name")} = ${normalizedNameSql("$1::text")}
           AND ${normalizedNameSql("$1::text")} <> ''`,
        [groupName]
      );
      return Result.ok(rows.map((row) => row.id));
    } catch (error) {
      console.error("Error finding class students:", describeError(error));
      return Result.fail("Failed to find class students");
    }
  }

  async save(user: User): Promise<Result<void>> {
    try {
      const existsQuery = "SELECT id FROM users WHERE id = $1";
      const existsResult = await this.pool.query(existsQuery, [user.id]);

      if (existsResult.rows.length > 0) {
        // Удалённую учётку save не меняет: строка ждёт окончательного удаления (BE-101).
        const updateQuery = `
          UPDATE users
          SET email = $2,
              first_name = $3,
              last_name = $4,
              group_name = $5,
              birth_date = $6,
              phone = $7,
              telegram = $8,
              vk_id = $9,
              avatar_url = $10,
              two_factor_enabled = $11,
              updated_at = NOW()
          WHERE id = $1 AND deleted_at IS NULL
        `;

        const updated = await this.pool.query(updateQuery, [
          user.id,
          user.email.value,
          user.firstName,
          user.lastName,
          user.groupName || null,
          user.birthDate || null,
          user.phone || null,
          user.telegram || null,
          user.vkId || null,
          user.avatarUrl || null,
          user.twoFactorEnabled ?? false,
        ]);
        if (updated.rowCount === 0) return Result.fail(USER_NOT_FOUND);
      } else {
        // Insert new user
        const insertQuery = `
          INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, birth_date, phone, telegram, is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at,
                             must_change_password, password_changed_at, temp_password_expires_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        `;

        await this.pool.query(insertQuery, [
          user.id,
          user.email.value,
          user.password.hash,
          user.firstName,
          user.lastName,
          user.role,
          user.groupName || null,
          user.birthDate || null,
          user.phone || null,
          user.telegram || null,
          user.isActive,
          user.vkId || null,
          user.avatarUrl || null,
          user.twoFactorEnabled ?? false,
          user.createdAt,
          user.updatedAt,
          user.mustChangePassword,
          user.passwordChangedAt ?? null,
          user.tempPasswordExpiresAt ?? null,
        ]);
      }

      return Result.ok();
    } catch (error) {
      if (isUniqueViolation(error)) return Result.fail(USER_EMAIL_TAKEN);
      console.error("Error saving user:", describeError(error));
      return Result.fail("Failed to save user");
    }
  }

  /**
   * Пароль и статус пишутся отдельными точечными UPDATE, а не через save(): иначе параллельное
   * обновление профиля (read-modify-write) могло бы откатить сброс пароля или блокировку.
   */
  async updatePassword(user: User, expectedRole?: Role, own?: OwnPasswordChange): Promise<Result<void>> {
    return this.changeGuarded({
      id: user.id,
      sql: `UPDATE users
         SET password_hash = $2, must_change_password = $3, password_changed_at = $4,
             temp_password_expires_at = $5, updated_at = NOW()
         WHERE id = $1 AND deleted_at IS NULL`,
      params: [user.id, user.password.hash, user.mustChangePassword, user.passwordChangedAt ?? null, user.tempPasswordExpiresAt ?? null],
      canRemoveSuperadmin: false,
      failureMessage: "Failed to update password",
      expectedRole,
      endsSessions: () => true,
      own,
    });
  }

  async setActive(id: string, isActive: boolean, expectedRole?: Role): Promise<Result<void>> {
    return this.changeGuarded({
      id,
      sql: `UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
      params: [id, isActive],
      canRemoveSuperadmin: !isActive,
      failureMessage: "Failed to update user status",
      expectedRole,
      endsSessions: () => !isActive,
    });
  }

  async update(id: string, changes: UserChanges, expectedRole?: Role): Promise<Result<User>> {
    const params: unknown[] = [id];
    const assignments: string[] = [];
    for (const key of Object.keys(UPDATE_COLUMNS) as Array<keyof UserChanges>) {
      const value = changes[key];
      if (value === undefined) continue;
      params.push(value === "" ? null : value);
      assignments.push(`${UPDATE_COLUMNS[key]} = $${params.length}`);
    }

    return this.changeGuarded({
      id,
      sql: `
        UPDATE users
        SET ${[...assignments, "updated_at = NOW()"].join(", ")}
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING id, email, password_hash, first_name, last_name, role, group_name,
                  birth_date, phone, telegram,
                  must_change_password, password_changed_at, temp_password_expires_at,
                  is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at`,
      params,
      canRemoveSuperadmin: changes.isActive === false || (changes.role !== undefined && changes.role !== "SUPERADMIN"),
      failureMessage: "Failed to update user",
      expectedRole,
      endsSessions: (role) => changes.isActive === false || (changes.role !== undefined && changes.role !== role),
      toValue: (row) => this.mapRowToUser(row),
    });
  }

  /**
   * Точечный UPDATE учётки в транзакции. Если он может убрать активного SUPERADMIN (canRemoveSuperadmin),
   * операции сериализуются advisory-локом, и после UPDATE проверяется, что активный SUPERADMIN остался;
   * если нет — откат и LAST_SUPERADMIN. Проверка срабатывает, только если цель была активным SUPERADMIN.
   * expectedRole и own.previousHash сверяются под FOR UPDATE: не совпали — откат и USER_ROLE_CHANGED
   * или USER_PASSWORD_CHANGED.
   */
  private async changeGuarded<T = void>(change: {
    id: string;
    sql: string;
    params: unknown[];
    canRemoveSuperadmin: boolean;
    failureMessage: string;
    expectedRole?: Role;
    /** Закрыть ли сессии пользователя в той же транзакции; аргумент — роль до изменения. */
    endsSessions: (previousRole: Role) => boolean;
    own?: OwnPasswordChange;
    /** Разбор строки RETURNING. */
    toValue?: (row: QueryResultRow) => T;
  }): Promise<Result<T>> {
    const { id, sql, params, canRemoveSuperadmin, failureMessage, expectedRole, endsSessions, own, toValue } = change;
    let client: PoolClient | undefined;
    let releaseError: Error | undefined;
    try {
      client = await this.pool.connect();
      await client.query("BEGIN");
      if (canRemoveSuperadmin) {
        await client.query("SELECT pg_advisory_xact_lock($1)", [SUPERADMIN_GUARD_LOCK_KEY]);
      }
      const before = await client.query(
        `SELECT role, password_hash, role = 'SUPERADMIN' AND is_active AS was_active_superadmin
         FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id]
      );
      if (before.rows.length === 0) {
        await client.query("ROLLBACK");
        return Result.fail(USER_NOT_FOUND);
      }
      if (expectedRole !== undefined && before.rows[0].role !== expectedRole) {
        await client.query("ROLLBACK");
        return Result.fail(USER_ROLE_CHANGED);
      }
      if (own && before.rows[0].password_hash !== own.previousHash) {
        await client.query("ROLLBACK");
        return Result.fail(USER_PASSWORD_CHANGED);
      }
      const changed = await client.query(sql, params);
      const value = toValue?.(changed.rows[0]);
      if (canRemoveSuperadmin && before.rows[0].was_active_superadmin) {
        const left = await client.query(
          `SELECT 1 FROM users WHERE role = 'SUPERADMIN' AND is_active AND deleted_at IS NULL LIMIT 1`
        );
        if (left.rows.length === 0) {
          await client.query("ROLLBACK");
          return Result.fail(LAST_SUPERADMIN);
        }
      }
      if (endsSessions(before.rows[0].role)) await endUserSessions(client, id);
      if (own && !(await insertSession(client, own.session))) {
        throw new Error("Session was not created: account is not active");
      }
      await client.query("COMMIT");
      return Result.ok(value);
    } catch (error) {
      // Не удался ROLLBACK — соединение не возвращаем в пул: release(err) его закроет.
      await client?.query("ROLLBACK").catch((rollbackError: Error) => { releaseError = rollbackError; });
      if (isUniqueViolation(error)) return Result.fail(USER_EMAIL_TAKEN);
      console.error(`${failureMessage}:`, describeError(error));
      return Result.fail(failureMessage);
    } finally {
      client?.release(releaseError);
    }
  }

  async findPasswordHashes(): Promise<Result<string[]>> {
    try {
      const result = await this.pool.query(`SELECT password_hash FROM users WHERE deleted_at IS NULL`);
      return Result.ok(result.rows.map((row: { password_hash: string }) => row.password_hash));
    } catch (error) {
      console.error("Error reading password hashes:", describeError(error));
      return Result.fail("Failed to read password hashes");
    }
  }

  async findAll(filter?: UserFilter): Promise<Result<PaginatedUsers>> {
    try {
      const conditions: string[] = ["deleted_at IS NULL"];
      const params: unknown[] = [];
      let paramIndex = 1;

      if (filter?.role) {
        conditions.push(`role = $${paramIndex++}`);
        params.push(filter.role);
      }

      if (filter?.isActive !== undefined) {
        conditions.push(`is_active = $${paramIndex++}`);
        params.push(filter.isActive);
      }

      if (filter?.groupName) {
        conditions.push(`group_name = $${paramIndex++}`);
        params.push(filter.groupName);
      }

      if (filter?.search) {
        conditions.push(`(first_name ILIKE $${paramIndex} OR last_name ILIKE $${paramIndex} OR email ILIKE $${paramIndex})`);
        // % и _ из запроса ищутся буквально: экранируем их и сам \ (escape-символ LIKE по умолчанию).
        params.push(`%${filter.search.replace(/[\\%_]/g, "\\$&")}%`);
        paramIndex++;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      // Count total
      const countQuery = `SELECT COUNT(*) as count FROM users ${whereClause}`;
      const countResult = await this.pool.query(countQuery, params);
      const total = parseInt(countResult.rows[0].count, 10);

      const page = Math.max(1, filter?.page || 1);
      const limit = Math.max(1, filter?.limit || 20);
      const totalPages = Math.ceil(total / limit) || 1;
      const offset = (page - 1) * limit;

      const dataQuery = `
        SELECT id, email, password_hash, first_name, last_name, role, group_name,
               birth_date, phone, telegram,
               must_change_password, password_changed_at, temp_password_expires_at,
               is_active, vk_id, avatar_url, two_factor_enabled, created_at, updated_at
        FROM users
        ${whereClause}
        ORDER BY created_at DESC, id
        LIMIT $${paramIndex++} OFFSET $${paramIndex++}
      `;
      params.push(limit, offset);

      const dataResult = await this.pool.query(dataQuery, params);
      const users = dataResult.rows.map((row) => this.mapRowToUser(row));

      return Result.ok({
        users,
        total,
        page,
        limit,
        totalPages,
      });
    } catch (error) {
      console.error("Error finding all users:", describeError(error));
      return Result.fail("Failed to find users");
    }
  }

  async delete(id: string, expectedRole?: Role): Promise<Result<void>> {
    return this.changeGuarded({
      id,
      sql: `UPDATE users SET deleted_at = NOW(), is_active = false, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
      params: [id],
      canRemoveSuperadmin: true,
      failureMessage: "Failed to delete user",
      expectedRole,
      endsSessions: () => true,
    });
  }

  async purgeDeletedBefore(cutoff: Date): Promise<Result<number>> {
    let client: PoolClient | undefined;
    let releaseError: Error | undefined;
    try {
      client = await this.pool.connect();
      await client.query("BEGIN");
      // deleted_at — timestamp без зоны (пишется NOW() в зоне сессии): $1::timestamptz приводится к той же зоне.
      const expired = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE deleted_at IS NOT NULL AND deleted_at < $1::timestamptz
         ORDER BY id FOR UPDATE`,
        [cutoff],
      );
      const ids = expired.rows.map((row) => row.id);
      if (ids.length > 0) {
        await anonymiseUserRecords(client, ids);
        // Остальное — внешними ключами: личные записи CASCADE, общие SET NULL (миграции 034 и 052).
        await client.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [ids]);
      }
      await client.query("COMMIT");
      return Result.ok(ids.length);
    } catch (error) {
      await client?.query("ROLLBACK").catch((rollbackError: Error) => {
        releaseError = rollbackError;
      });
      console.error("Error purging deleted users:", describeError(error));
      return Result.fail("Failed to purge deleted users");
    } finally {
      client?.release(releaseError);
    }
  }

  async countByRole(): Promise<Result<Record<Role, number>>> {
    try {
      const query = `
        SELECT role, COUNT(*) as count
        FROM users
        WHERE deleted_at IS NULL AND is_active = true
        GROUP BY role
      `;
      const result = await this.pool.query(query);
      const counts: Record<Role, number> = {
        STUDENT: 0,
        TEACHER: 0,
        STAFF: 0,
        ADMIN: 0,
        SUPERADMIN: 0,
      };
      for (const row of result.rows) {
        if (row.role in counts) {
          counts[row.role as Role] = parseInt(row.count, 10);
        }
      }
      return Result.ok(counts);
    } catch (error) {
      console.error("Error counting users by role:", describeError(error));
      return Result.fail("Failed to count users by role");
    }
  }

  /**
   * Строка SELECT → User. Читаются только столбцы из SELECT: удалённые строки не выбираются (deletedAt
   * всегда пуст), house/is_boarding/room_number не читаются — остаются значения по умолчанию (BE-101).
   */
  private mapRowToUser(row: QueryResultRow): User {
    const emailResult = Email.create(row.email);
    if (emailResult.isFailure) {
      throw new Error(`Invalid email in database: ${row.email}`);
    }

    const password = Password.fromHash(row.password_hash);

    const user = new User(
      row.id,
      emailResult.value,
      password,
      row.first_name,
      row.last_name,
      row.role as Role,
      new Date(row.created_at),
      new Date(row.updated_at),
      row.is_active,
      row.vk_id,
      row.avatar_url,
      row.two_factor_enabled ?? false,
      undefined,
      row.group_name || undefined,
      formatDateColumn(row.birth_date),
      row.phone || undefined,
      row.telegram || undefined
    );
    user.mustChangePassword = row.must_change_password ?? false;
    user.passwordChangedAt = row.password_changed_at ? new Date(row.password_changed_at) : undefined;
    user.tempPasswordExpiresAt = row.temp_password_expires_at ? new Date(row.temp_password_expires_at) : undefined;
    return user;
  }
}
