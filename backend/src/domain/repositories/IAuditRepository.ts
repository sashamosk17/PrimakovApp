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
  /** Записи строго раньше этого момента. */
  beforeDate?: Date;
}

export type AuditSubjectKind =
  | "USER" | "REQUEST" | "LEAVE_REQUEST" | "DEPARTURE" | "CHECKIN" | "ANNOUNCEMENT" | "STORY" | "QUOTE"
  | "SUBJECT" | "DISH" | "PRESET" | "SURVEY" | "MENU" | "LESSON" | "SCHEDULE" | "RATING" | "HOUSE_POINTS" | "DEADLINE" | "MAP";

/** То, над чем совершено действие, найденное по id: имя человека, название записи. */
export interface AuditSubject {
  kind: AuditSubjectKind;
  title: string;
  /** Описание заявки, тип приёма пищи меню, группа и день урока. */
  detail?: string;
}

export interface AuditActor {
  id: string;
  name: string;
}

export interface AuditFilterOptions {
  actors: AuditActor[];
  actions: string[];
}

export interface IAuditRepository {
  record(entry: Omit<AuditLogEntry, "id" | "createdAt">): Promise<Result<AuditLogEntry>>;
  getRecent(options?: AuditQueryOptions): Promise<Result<AuditLogEntry[]>>;
  count(options?: AuditQueryOptions): Promise<Result<number>>;
  /** Кто и какие действия есть в журнале — для списков фильтров. */
  getFilterOptions(): Promise<Result<AuditFilterOptions>>;
  /** Объекты по их id; не найденных (удалённых) в ответе нет. */
  getSubjects(ids: string[]): Promise<Result<Record<string, AuditSubject>>>;
  /** Различные entityId записей с действием action и created_at не раньше since. */
  getEntityIdsSince(action: string, since: Date): Promise<Result<string[]>>;
  /** Удаляет записи с created_at строго раньше cutoff; возвращает их число. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}

