import { Result } from "../../shared/Result";

export type RequestType = "IT" | "MAINTENANCE" | "CLEANING" | "OTHER";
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
  /** "" — учётка создателя стёрта (BE-68): установленные APK читают поле как обязательную строку. */
  creatorId: string;
  assigneeId?: string;
  /** Имя и фамилия при чтении; при записи не используются (BE-272). */
  creatorName?: string;
  assigneeName?: string;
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

/** Запись истории заметок заявки (BE-131). */
export interface RequestComment {
  id: string;
  /** null — заметка перенесена из старого поля notes или автор удалён. */
  authorId: string | null;
  authorName: string | null;
  text: string;
  createdAt: Date;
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
  /** Непустая заметка сразу попадает в историю от имени создателя. */
  save(request: Request): Promise<Result<void>>;
  /**
   * Записывает только поля из `changes` (и updatedAt), если заявка в хранилище всё ещё отвечает `expected`.
   * Новый непустой текст заметки в той же транзакции попадает в историю от имени `authorId` (BE-131).
   * Возвращает заявку, какой она стала в хранилище; иначе — Result.fail(REQUEST_CONFLICT).
   */
  update(
    id: string,
    changes: RequestChanges,
    expected: RequestExpectation,
    authorId: string
  ): Promise<Result<Request>>;
  /** Последние `limit` записей истории, старые первыми. */
  getComments(requestId: string, limit: number): Promise<Result<RequestComment[]>>;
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

