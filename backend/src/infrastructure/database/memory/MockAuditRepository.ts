import { Result } from "../../../shared/Result";
import {
  AuditLogEntry,
  AuditQueryOptions,
  IAuditRepository,
} from "../../../domain/repositories/IAuditRepository";

export class MockAuditRepository implements IAuditRepository {
  private logs: AuditLogEntry[] = [];
  private sequence = 0;

  constructor(initialLogs: AuditLogEntry[] = [], private readonly now: () => Date = () => new Date()) {
    this.logs = [...initialLogs];
  }

  async record(entry: Omit<AuditLogEntry, "id" | "createdAt">): Promise<Result<AuditLogEntry>> {
    const newEntry: AuditLogEntry = {
      ...entry,
      // Возрастающий id: при равном времени новая запись идёт первой (id DESC).
      id: `audit-${String(++this.sequence).padStart(10, "0")}`,
      createdAt: this.now(),
    };
    this.logs.unshift(newEntry);
    return Result.ok(newEntry);
  }

  /** Фильтры и порядок как в PostgresAuditRepository: created_at DESC, id DESC; границы дат включены. */
  private filter(options: AuditQueryOptions): AuditLogEntry[] {
    const { entity, action, userId, fromDate, toDate } = options;
    return this.logs
      .filter(
        (l) =>
          (!entity || l.entity === entity) &&
          (!action || l.action === action) &&
          (!userId || l.userId === userId) &&
          (!fromDate || l.createdAt.getTime() >= fromDate.getTime()) &&
          (!toDate || l.createdAt.getTime() <= toDate.getTime()),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  }

  async getRecent(options: AuditQueryOptions = {}): Promise<Result<AuditLogEntry[]>> {
    const limit = Math.min(Math.max(options.limit || 50, 1), 200);
    const offset = Math.max(options.offset || 0, 0);

    return Result.ok(this.filter(options).slice(offset, offset + limit));
  }

  async getEntityIdsSince(action: string, since: Date): Promise<Result<string[]>> {
    const ids = this.logs
      .filter((l) => l.action === action && l.createdAt.getTime() >= since.getTime())
      .flatMap((l) => (l.entityId ? [l.entityId] : []));
    return Result.ok([...new Set(ids)]);
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    const before = this.logs.length;
    this.logs = this.logs.filter((l) => l.createdAt.getTime() >= cutoff.getTime());
    return Result.ok(before - this.logs.length);
  }

  async count(options: AuditQueryOptions = {}): Promise<Result<number>> {
    return Result.ok(this.filter(options).length);
  }
}

