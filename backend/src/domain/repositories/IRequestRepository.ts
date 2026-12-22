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

export interface RequestPage {
  limit: number;
  offset: number;
}

export interface IRequestRepository {
  getAll?(): Promise<Result<Request[]>>;
  getById(id: string): Promise<Result<Request | null>>;
  /** Новые первыми. */
  getByCreator(creatorId: string, page: RequestPage): Promise<Result<Request[]>>;
  getByAssignee(assigneeId: string): Promise<Result<Request[]>>;
  getByStatus(status: RequestStatus): Promise<Result<Request[]>>;
  /** От срочных к низким, при равном приоритете новые первыми. */
  getByType(type: RequestType, page: RequestPage): Promise<Result<Request[]>>;
  getByRoom(roomId: string): Promise<Result<Request[]>>;
  getActive(): Promise<Result<Request[]>>;
  save(request: Request): Promise<Result<void>>;
  /**
   * Записывает поля заявки, кроме SLA, только если её статус в хранилище всё ещё `expectedStatus`.
   * Иначе — Result.fail(REQUEST_CONFLICT).
   */
  update(request: Request, expectedStatus: RequestStatus): Promise<Result<void>>;
  /** Записывает только поля SLA. false — заявка уже закрыта или не существует, ничего не записано. */
  updateSla(id: string, slaDeadlineAt: Date, slaBreached: boolean): Promise<Result<boolean>>;
}

