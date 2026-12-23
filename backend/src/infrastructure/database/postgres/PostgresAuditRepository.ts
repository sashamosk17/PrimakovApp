import { Pool } from "pg";
import { Result } from "../../../shared/Result";
import {
  AuditLogEntry,
  AuditQueryOptions,
  IAuditRepository,
} from "../../../domain/repositories/IAuditRepository";
import { describeError } from "../../../shared/describeError";

/** Общий фильтр getRecent и count: total должен совпадать с выборкой. Таблица — под псевдонимом `a`. */
function buildWhere(options: AuditQueryOptions): { whereClause: string; params: unknown[] } {
  const filters: Array<[string, unknown]> = [
    ["a.entity =", options.entity],
    ["a.action =", options.action],
    ["a.user_id =", options.userId],
    ["a.created_at >=", options.fromDate],
    ["a.created_at <=", options.toDate],
  ];
  const active = filters.filter(([, value]) => Boolean(value));
  const conditions = active.map(([column], index) => `${column} $${index + 1}`);

  return {
    whereClause: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    params: active.map(([, value]) => value),
  };
}

export class PostgresAuditRepository implements IAuditRepository {
  constructor(private readonly pool: Pool) {}

  async record(entry: Omit<AuditLogEntry, "id" | "createdAt">): Promise<Result<AuditLogEntry>> {
    try {
      const query = `
        INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, user_id, action, entity, entity_id, details, ip_address, created_at
      `;

      const params = [
        entry.userId || null,
        entry.action,
        entry.entity,
        entry.entityId || null,
        entry.details ? JSON.stringify(entry.details) : null,
        entry.ipAddress || null,
      ];

      const res = await this.pool.query(query, params);
      const row = res.rows[0];

      return Result.ok({
        id: row.id,
        userId: row.user_id,
        userEmail: entry.userEmail,
        action: row.action,
        entity: row.entity,
        entityId: row.entity_id,
        details: row.details,
        ipAddress: row.ip_address,
        createdAt: new Date(row.created_at),
      });
    } catch (err) {
      console.error("[PostgresAuditRepository] Error recording audit log:", describeError(err));
      return Result.fail("Failed to record audit log");
    }
  }

  async getRecent(options: AuditQueryOptions = {}): Promise<Result<AuditLogEntry[]>> {
    try {
      const limit = Math.min(Math.max(options.limit || 50, 1), 200);
      const offset = Math.max(options.offset || 0, 0);

      const { whereClause, params } = buildWhere(options);
      let paramIdx = params.length + 1;

      const query = `
        SELECT 
          a.id, 
          a.user_id, 
          a.action, 
          a.entity, 
          a.entity_id, 
          a.details, 
          a.ip_address, 
          a.created_at,
          u.email as user_email,
          CONCAT(u.first_name, ' ', u.last_name) as user_name
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        ${whereClause}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${paramIdx++} OFFSET $${paramIdx++}
      `;

      params.push(limit, offset);

      const res = await this.pool.query(query, params);

      const entries: AuditLogEntry[] = res.rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        userEmail: row.user_email || undefined,
        userName: row.user_name ? row.user_name.trim() : undefined,
        action: row.action,
        entity: row.entity,
        entityId: row.entity_id,
        details: row.details,
        ipAddress: row.ip_address,
        createdAt: new Date(row.created_at),
      }));

      return Result.ok(entries);
    } catch (err) {
      console.error("[PostgresAuditRepository] Error fetching audit logs:", describeError(err));
      return Result.fail("Failed to fetch audit logs");
    }
  }

  async getEntityIdsSince(action: string, since: Date): Promise<Result<string[]>> {
    try {
      const res = await this.pool.query(
        `SELECT DISTINCT entity_id FROM audit_logs
         WHERE action = $1 AND created_at >= $2 AND entity_id IS NOT NULL`,
        [action, since],
      );
      return Result.ok(res.rows.map((row) => row.entity_id));
    } catch (err) {
      console.error("[PostgresAuditRepository] Error reading audited entity ids:", describeError(err));
      return Result.fail("Failed to read audited entity ids");
    }
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    try {
      const res = await this.pool.query("DELETE FROM audit_logs WHERE created_at < $1", [cutoff]);
      return Result.ok(res.rowCount ?? 0);
    } catch (err) {
      console.error("[PostgresAuditRepository] Error deleting expired audit logs:", describeError(err));
      return Result.fail("Failed to delete expired audit logs");
    }
  }

  async count(options: AuditQueryOptions = {}): Promise<Result<number>> {
    try {
      const { whereClause, params } = buildWhere(options);
      const query = `SELECT COUNT(*)::int as count FROM audit_logs a ${whereClause}`;

      const res = await this.pool.query(query, params);
      return Result.ok(res.rows[0]?.count || 0);
    } catch (err) {
      console.error("[PostgresAuditRepository] Error counting audit logs:", describeError(err));
      return Result.fail("Failed to count audit logs");
    }
  }
}

