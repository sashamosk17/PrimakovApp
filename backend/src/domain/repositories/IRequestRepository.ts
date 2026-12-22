import { Result } from "../../shared/Result";

export type RequestType = "IT" | "MAINTENANCE" | "CLEANING";
export type RequestStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type RequestPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

/** Заявку изменили после чтения (статус уже другой) или её больше нет. */
export const REQUEST_CONFLICT = "Request was modified by another process. Please retry.";

export interface Request {
  id: string;
  type: RequestType;
  title: string;
  description: string;
  status: RequestStatus;
  priority: RequestPriority;
  creatorId: string;
  assigneeId?: string;
  roomId?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  notes?: string;
  slaDeadlineAt?: Date;
  slaBreached?: boolean;
}

/** Только изменяемые поля: не переданное (undefined) не пишется, null или "" очищает. */
export interface RequestChanges {
  status?: RequestStatus;
  priority?: RequestPriority;
  assigneeId?: string | null;
  notes?: string | null;
  completedAt?: Date;
  slaDeadlineAt?: Date;
}

/** Условия записи: какой заявка должна всё ещё быть в хранилище. */
export interface RequestExpectation {
  status: RequestStatus;
  /** Задан, когда право на запись опирается на то, что пишущий — всё ещё исполнитель (BE-200). */
  assigneeId?: string;
}

export interface RequestPage {
  limit: number;
  offset: number;
}

export interface IRequestRepository {
  /** Вся история без лимита — для сводных показателей, не для выдачи клиенту. */
  getAll?(): Promise<Result<Request[]>>;
  /** Открытые от срочных к низким, при равном приоритете новые первыми; затем закрытые, новые первыми. */
  getPage(page: RequestPage): Promise<Result<Request[]>>;
  getById(id: string): Promise<Result<Request | null>>;
  /** Новые первыми. */
  getByCreator(creatorId: string, page: RequestPage): Promise<Result<Request[]>>;
  /** Открытые от срочных к низким, при равном приоритете старые первыми; затем закрытые, новые первыми. */
  getByAssignee(assigneeId: string, page: RequestPage): Promise<Result<Request[]>>;
  getByStatus(status: RequestStatus): Promise<Result<Request[]>>;
  /** От срочных к низким, при равном приоритете новые первыми. */
  getByType(type: RequestType, page: RequestPage): Promise<Result<Request[]>>;
  getByRoom(roomId: string): Promise<Result<Request[]>>;
  getActive(): Promise<Result<Request[]>>;
  save(request: Request): Promise<Result<void>>;
  /**
   * Записывает только поля из `changes` (и updatedAt), если заявка в хранилище всё ещё отвечает `expected`.
   * Возвращает заявку, какой она стала в хранилище; иначе — Result.fail(REQUEST_CONFLICT).
   */
  update(id: string, changes: RequestChanges, expected: RequestExpectation): Promise<Result<Request>>;
  /**
   * Записывает только поля SLA. false — ничего не записано: заявка закрыта, не существует
   * или её приоритет уже не `expectedPriority`, по которому посчитан срок (BE-230).
   */
  updateSla(
    id: string,
    slaDeadlineAt: Date,
    slaBreached: boolean,
    expectedPriority: RequestPriority
  ): Promise<Result<boolean>>;
}

