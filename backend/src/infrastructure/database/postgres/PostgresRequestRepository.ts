/**
 * PostgreSQL implementation of IRequestRepository
 *
 * Handles IT, maintenance, and cleaning request tickets.
 */

import { Pool, QueryResultRow } from "pg";
import { Result } from "../../../shared/Result";
import {
  REQUEST_CONFLICT,
  Request,
  RequestChanges,
  RequestComment,
  RequestExpectation,
  RequestType,
  RequestStatus,
  RequestPage,
  RequestPriority,
  IRequestRepository,
} from "../../../domain/repositories/IRequestRepository";
import { isUuid } from "../../../shared/utils/isUuid";
import { describeError } from "../../../shared/describeError";
export { Request, RequestType, RequestStatus, RequestPriority, IRequestRepository };

/** `priority` — VARCHAR: сортировка по самой строке ставит HIGH после LOW. */
const PRIORITY_RANK =
  "CASE priority WHEN 'URGENT' THEN 4 WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 WHEN 'LOW' THEN 1 ELSE 0 END";

const IS_CLOSED = "status IN ('COMPLETED', 'CANCELLED')";
/** Закрытые — в конце и без учёта приоритета: иначе старые срочные вытеснят со страницы недавние. */
const OPEN_FIRST = `(${IS_CLOSED}), CASE WHEN ${IS_CLOSED} THEN 0 ELSE ${PRIORITY_RANK} END DESC`;

const UPDATE_COLUMNS: Record<keyof RequestChanges, string> = {
  status: "status",
  priority: "priority",
  assigneeId: "assignee_id",
  notes: "notes",
  completedAt: "completed_at",
  slaDeadlineAt: "sla_deadline_at",
};

/** Пробельная заметка в историю не попадает. */
const HAS_TEXT = "notes ~ '[^[:space:]]'";

export class PostgresRequestRepository implements IRequestRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        ORDER BY ${PRIORITY_RANK} DESC, created_at DESC
      `;

      const result = await this.pool.query(query);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting all requests:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getPage(page: RequestPage): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        ORDER BY ${OPEN_FIRST}, created_at DESC, id
        LIMIT $1 OFFSET $2
      `;

      const result = await this.pool.query(query, [page.limit, page.offset]);
      return Result.ok(result.rows.map((row) => this.mapRowToRequest(row)));
    } catch (error) {
      console.error("Error getting requests page:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getById(id: string): Promise<Result<Request | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE id = $1
      `;

      const result = await this.pool.query(query, [id]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const request = this.mapRowToRequest(result.rows[0]);
      return Result.ok(request);
    } catch (error) {
      console.error("Error getting request by id:", describeError(error));
      return Result.fail("Failed to get request");
    }
  }

  async getByCreator(creatorId: string, page: RequestPage): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE creator_id = $1
        ORDER BY (${IS_CLOSED}), created_at DESC, id
        LIMIT $2 OFFSET $3
      `;

      const result = await this.pool.query(query, [creatorId, page.limit, page.offset]);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting requests by creator:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getByAssignee(assigneeId: string, page: RequestPage): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE assignee_id = $1
        ORDER BY ${OPEN_FIRST}, CASE WHEN ${IS_CLOSED} THEN NULL ELSE created_at END, created_at DESC, id
        LIMIT $2 OFFSET $3
      `;

      const result = await this.pool.query(query, [assigneeId, page.limit, page.offset]);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting requests by assignee:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getByStatus(status: RequestStatus): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE status = $1
        ORDER BY ${PRIORITY_RANK} DESC, created_at ASC
      `;

      const result = await this.pool.query(query, [status]);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting requests by status:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getByType(type: RequestType, page: RequestPage): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE type = $1
        ORDER BY ${PRIORITY_RANK} DESC, created_at DESC, id
        LIMIT $2 OFFSET $3
      `;

      const result = await this.pool.query(query, [type, page.limit, page.offset]);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting requests by type:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getByRoom(roomId: string): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE room_id = $1
        ORDER BY created_at DESC
      `;

      const result = await this.pool.query(query, [roomId]);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting requests by room:", describeError(error));
      return Result.fail("Failed to get requests");
    }
  }

  async getActive(): Promise<Result<Request[]>> {
    try {
      const query = `
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM requests
        WHERE status NOT IN ('COMPLETED', 'CANCELLED')
        ORDER BY ${PRIORITY_RANK} DESC, created_at ASC
      `;

      const result = await this.pool.query(query);
      const requests = result.rows.map((row) => this.mapRowToRequest(row));

      return Result.ok(requests);
    } catch (error) {
      console.error("Error getting active requests:", describeError(error));
      return Result.fail("Failed to get active requests");
    }
  }

  async save(request: Request): Promise<Result<void>> {
    try {
      // Один оператор: заявка и её первый комментарий записываются вместе или никак
      const query = `
        WITH created AS (
          INSERT INTO requests (id, type, title, description, status, priority, creator_id,
                               assignee_id, room_id, created_at, updated_at, completed_at, notes,
                               sla_deadline_at, sla_breached)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          RETURNING id, creator_id, notes
        )
        INSERT INTO request_comments (request_id, author_id, text, created_at)
        SELECT id, creator_id, notes, clock_timestamp()
        FROM created
        WHERE ${HAS_TEXT}
      `;

      await this.pool.query(query, [
        request.id,
        request.type,
        request.title,
        request.description,
        request.status,
        request.priority,
        request.creatorId,
        request.assigneeId || null,
        request.roomId || null,
        request.createdAt,
        request.updatedAt,
        request.completedAt || null,
        request.notes || null,
        request.slaDeadlineAt || null,
        request.slaBreached ?? false,
      ]);

      return Result.ok();
    } catch (error) {
      console.error("Error saving request:", describeError(error));
      return Result.fail("Failed to save request");
    }
  }

  async update(
    id: string,
    changes: RequestChanges,
    expected: RequestExpectation,
    authorId: string
  ): Promise<Result<Request>> {
    const params: unknown[] = [id, expected.status, authorId];
    const conditions = ["id = $1", "status = $2"];
    if (expected.assigneeId !== undefined) {
      params.push(expected.assigneeId);
      conditions.push(`assignee_id = $${params.length}`);
    }
    const assignments: string[] = [];
    for (const key of Object.keys(UPDATE_COLUMNS) as Array<keyof RequestChanges>) {
      const value = changes[key];
      if (value === undefined) continue;
      params.push(value === "" ? null : value);
      assignments.push(`${UPDATE_COLUMNS[key]} = $${params.length}`);
    }

    try {
      // Блокировка в previous даёт прежнюю заметку из последней версии строки: одновременный повтор
      // того же текста не задваивается. clock_timestamp() — порядок истории совпадает с порядком записи.
      const query = `
        WITH previous AS (
          SELECT id, notes FROM requests WHERE ${conditions.join(" AND ")} FOR UPDATE
        ), updated AS (
          UPDATE requests r
          SET ${[...assignments, "updated_at = NOW()"].join(", ")}
          FROM previous p
          WHERE r.id = p.id
          RETURNING r.*, p.notes AS previous_notes
        ), commented AS (
          INSERT INTO request_comments (request_id, author_id, text, created_at)
          SELECT id, $3::uuid, notes, clock_timestamp()
          FROM updated
          WHERE ${HAS_TEXT} AND notes IS DISTINCT FROM previous_notes
        )
        SELECT id, type, title, description, status, priority, creator_id, assignee_id,
               room_id, created_at, updated_at, completed_at, notes, sla_deadline_at, sla_breached
        FROM updated
      `;

      const result = await this.pool.query(query, params);
      if (result.rows.length === 0) return Result.fail(REQUEST_CONFLICT);

      return Result.ok(this.mapRowToRequest(result.rows[0]));
    } catch (error) {
      console.error("Error updating request:", describeError(error));
      return Result.fail("Failed to update request");
    }
  }

  async getComments(requestId: string, limit: number): Promise<Result<RequestComment[]>> {
    try {
      const query = `
        SELECT c.id, c.author_id, c.text, c.created_at,
               NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), '') AS author_name
        FROM (
          SELECT id, author_id, text, created_at
          FROM request_comments
          WHERE request_id = $1
          ORDER BY created_at DESC, id DESC
          LIMIT $2
        ) c
        LEFT JOIN users u ON u.id = c.author_id
        ORDER BY c.created_at, c.id
      `;

      const result = await this.pool.query(query, [requestId, limit]);
      return Result.ok(
        result.rows.map((row) => ({
          id: row.id,
          authorId: row.author_id,
          authorName: row.author_name,
          text: row.text,
          createdAt: row.created_at,
        }))
      );
    } catch (error) {
      console.error("Error getting request comments:", describeError(error));
      return Result.fail("Failed to get request comments");
    }
  }

  async updateSla(
    id: string,
    slaDeadlineAt: Date,
    slaBreached: boolean,
    expectedPriority: RequestPriority
  ): Promise<Result<boolean>> {
    try {
      const query = `
        UPDATE requests
        SET sla_deadline_at = $2,
            sla_breached = $3,
            updated_at = NOW()
        WHERE id = $1 AND status NOT IN ('COMPLETED', 'CANCELLED') AND priority = $4
      `;

      const result = await this.pool.query(query, [id, slaDeadlineAt, slaBreached, expectedPriority]);

      return Result.ok(result.rowCount !== 0);
    } catch (error) {
      console.error("Error updating request SLA:", describeError(error));
      return Result.fail("Failed to update request SLA");
    }
  }

  /**
   * Map database row to Request object
   */
  private mapRowToRequest(row: QueryResultRow): Request {
    return {
      id: row.id,
      type: row.type as RequestType,
      title: row.title,
      description: row.description,
      status: row.status as RequestStatus,
      priority: row.priority as RequestPriority,
      creatorId: row.creator_id ?? "",
      assigneeId: row.assignee_id,
      roomId: row.room_id,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
      notes: row.notes,
      slaDeadlineAt: row.sla_deadline_at ? new Date(row.sla_deadline_at) : undefined,
      slaBreached: Boolean(row.sla_breached),
    };
  }
}
