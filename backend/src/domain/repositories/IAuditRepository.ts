import { Result } from "../../shared/Result";

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  userEmail?: string;
  userName?: string;
  action: string;
  entity: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

export interface AuditQueryOptions {
  limit?: number;
  offset?: number;
  entity?: string;
  action?: string;
  userId?: string;
  fromDate?: Date;
  toDate?: Date;
}

export interface IAuditRepository {
  record(entry: Omit<AuditLogEntry, "id" | "createdAt">): Promise<Result<AuditLogEntry>>;
  getRecent(options?: AuditQueryOptions): Promise<Result<AuditLogEntry[]>>;
  count(options?: AuditQueryOptions): Promise<Result<number>>;
  /** Различные entityId записей с действием action и created_at не раньше since. */
  getEntityIdsSince(action: string, since: Date): Promise<Result<string[]>>;
  /** Удаляет записи с created_at строго раньше cutoff; возвращает их число. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}

