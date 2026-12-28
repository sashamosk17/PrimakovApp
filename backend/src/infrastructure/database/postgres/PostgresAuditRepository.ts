import { Pool } from "pg";
import { Result } from "../../../shared/Result";
import {
  AuditFilterOptions,
  AuditLogEntry,
  AuditQueryOptions,
  AuditSubject,
  IAuditRepository,
} from "../../../domain/repositories/IAuditRepository";
import { describeError } from "../../../shared/describeError";

/** Один запрос на всю страницу журнала: id — UUID и не повторяются между таблицами. */
const SUBJECTS_SQL = `
  SELECT id, 'USER' AS kind, CONCAT_WS(' ', first_name, last_name) AS title, NULL AS detail
    FROM users WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'REQUEST', title, description FROM requests WHERE id = ANY($1::uuid[])
  UNION ALL SELECT l.id, 'LEAVE_REQUEST', CONCAT_WS(' ', u.first_name, u.last_name), NULL
    FROM weekend_leave_requests l JOIN users u ON u.id = l.student_id WHERE l.id = ANY($1::uuid[])
  UNION ALL SELECT m.id, 'DEPARTURE', CONCAT_WS(' ', u.first_name, u.last_name), NULL
    FROM boarding_departure_marks m JOIN users u ON u.id = m.student_id WHERE m.id = ANY($1::uuid[])
  UNION ALL SELECT c.id, 'CHECKIN', CONCAT_WS(' ', u.first_name, u.last_name), NULL
    FROM boarding_checkins c JOIN users u ON u.id = c.student_id WHERE c.id = ANY($1::uuid[])
  UNION ALL SELECT id, 'ANNOUNCEMENT', title, NULL FROM announcements WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'STORY', title, NULL FROM stories WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'QUOTE', text, NULL FROM quotes WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'SUBJECT', name, NULL FROM subjects WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'DISH', name, NULL FROM menu_items WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'DISH', name, NULL FROM dishes WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'SURVEY', title, NULL FROM surveys WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'PRESET', name, NULL FROM menu_presets WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'MENU', to_char(date, 'DD.MM.YYYY'), meal_type FROM canteen_menu WHERE id = ANY($1::uuid[])
  UNION ALL SELECT l.id, 'LESSON', l.subject, CONCAT_WS(', ', s.group_id, to_char(s.date, 'DD.MM.YYYY'))
    FROM lessons l JOIN schedules s ON s.id = l.schedule_id WHERE l.id = ANY($1::uuid[])
  UNION ALL SELECT id, 'SCHEDULE', group_id, to_char(date, 'DD.MM.YYYY') FROM schedules WHERE id = ANY($1::uuid[])
  UNION ALL SELECT r.id, 'RATING', CONCAT_WS(' ', u.first_name, u.last_name), NULL
    FROM ratings r JOIN users u ON u.id = r.teacher_id WHERE r.id = ANY($1::uuid[])
  UNION ALL SELECT id, 'HOUSE_POINTS', reason, house FROM house_point_transactions WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'DEADLINE', title, NULL FROM deadlines WHERE id = ANY($1::uuid[])
  UNION ALL SELECT id, 'MAP', title, NULL FROM map_versions WHERE id = ANY($1::uuid[])
`;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Общий фильтр getRecent и count: total должен совпадать с выборкой. Таблица — под псевдонимом `a`. */
function buildWhere(options: AuditQueryOptions): { whereClause: string; params: unknown[] } {
  const filters: Array<[string, unknown]> = [
    ["a.entity =", options.entity],
    ["a.action =", options.action],
    ["a.user_id =", options.userId],
    ["a.created_at >=", options.fromDate],
    ["a.created_at <=", options.toDate],
    ["a.created_at <", options.beforeDate],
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

  async getSubjects(ids: string[]): Promise<Result<Record<string, AuditSubject>>> {
    // entity_id — строка: не-UUID уронил бы приведение типа на весь запрос
    const uuids = ids.filter((id) => UUID_PATTERN.test(id));
    if (uuids.length === 0) return Result.ok({});
    try {
      const res = await this.pool.query(SUBJECTS_SQL, [uuids]);
      return Result.ok(
        Object.fromEntries(
          res.rows.map((row) => [row.id, { kind: row.kind, title: row.title, detail: row.detail ?? undefined }])
        )
      );
    } catch (err) {
      console.error("[PostgresAuditRepository] Error reading audited records:", describeError(err));
      return Result.fail("Failed to read audited records");
    }
  }

  async getFilterOptions(): Promise<Result<AuditFilterOptions>> {
    try {
      const actors = await this.pool.query(
        `SELECT u.id, COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS name
         FROM users u WHERE EXISTS (SELECT 1 FROM audit_logs a WHERE a.user_id = u.id)
         ORDER BY name, u.id`
      );
      const actions = await this.pool.query("SELECT DISTINCT action FROM audit_logs ORDER BY action");
      return Result.ok({
        actors: actors.rows.map((row) => ({ id: row.id, name: row.name })),
        actions: actions.rows.map((row) => row.action),
      });
    } catch (err) {
      console.error("[PostgresAuditRepository] Error reading audit filters:", describeError(err));
      return Result.fail("Failed to read audit filters");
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

