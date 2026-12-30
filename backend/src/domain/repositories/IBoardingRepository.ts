import { BoardingCheckIn } from "../entities/BoardingCheckIn";
import { BoardingDeparture, DepartureFilter, NewDepartureMark } from "../entities/BoardingDeparture";
import { CampusPresence } from "../value-objects/CampusZone";
import { LeaveCreationRefusal, LeaveStatus, WeekendLeaveRequest } from "../entities/WeekendLeaveRequest";

export interface StudentBoardingStatus {
  lastCheckIn?: BoardingCheckIn;
  activeLeave?: WeekendLeaveRequest;
  recentCheckIns?: BoardingCheckIn[];
}

export interface BoardingRosterItem {
  studentId: string;
  studentName: string;
  groupName: string;
  roomNumber?: string;
  status: string;
  lastCheckInTime?: string;
  /** Где сделана эта отметка (BE-137); нет отметки — нет и пометы. */
  campusPresence?: CampusPresence;
  hasActiveLeave: boolean;
  transportType?: string;
  /** Последняя отметка «уехал / не уехал» за сегодняшний московский день; нет — не отмечали. */
  departure?: { departed: boolean; markedAt: string; markedByName: string | null };
}

export type LeaveCreationOutcome = "CREATED" | LeaveCreationRefusal;
export type LeaveDecision = "APPROVED" | "REJECTED";
export type LeaveDecisionOutcome = "UPDATED" | "NOT_FOUND" | "OWN_REQUEST" | "ALREADY_DECIDED" | "EXPIRED";

export interface ClosedLeavesBatch {
  closedIds: string[];
  /** Просроченные, но не закрытые: их сейчас решает сотрудник или другой экземпляр сервера. */
  skippedIds: string[];
}

/** Решение, о котором ученик ещё не уведомлён; `expired` — заявку отклонила система. */
export interface UnnotifiedDecision {
  leave: WeekendLeaveRequest;
  expired: boolean;
}

/** Заявка для её автора; `expired` — отклонила система, а не сотрудник (BE-306). */
export interface StudentLeave {
  leave: WeekendLeaveRequest;
  expired: boolean;
}

export interface LeaveRequestFilter {
  studentId?: string;
  status?: LeaveStatus;
  /** Решённые заявки, созданные раньше, не попадают в выборку; на PENDING не действует. */
  decidedCreatedSince?: Date;
  /** PENDING, возвращение по которым к этому моменту прошло, не попадают в выборку; на решённые не действует. */
  pendingReturnAfter?: Date;
  limit: number;
}

export interface IBoardingRepository {
  checkIn(checkIn: BoardingCheckIn): Promise<void>;
  /** `activeLeave` — действующая на `now` заявка, а не любая одобренная. */
  getStudentStatus(studentId: string, now: Date): Promise<StudentBoardingStatus>;
  /**
   * Атомарно проверяет заявку против остальных заявок ученика и сохраняет: пересечение с PENDING и APPROVED (BE-154),
   * число непросроченных PENDING на момент `request.createdAt` (BE-206). Правило — `leaveCreationRefusal`.
   */
  createLeaveRequest(request: WeekendLeaveRequest): Promise<LeaveCreationOutcome>;
  /** Сначала PENDING, затем решённые; внутри — от новых к старым, поэтому лимит срезает решённые первыми. */
  getLeaveRequests(filter: LeaveRequestFilter): Promise<WeekendLeaveRequest[]>;
  /** Заявки одного ученика от новых к старым, независимо от статуса (BE-306). */
  getStudentLeaveRequests(studentId: string, limit: number): Promise<StudentLeave[]>;
  /** id ученика → «Фамилия Имя»; удалённых и неизвестных в ответе нет (BE-258). */
  getStudentNames(studentIds: string[]): Promise<Map<string, string>>;
  findLeaveRequestsByIds(ids: string[]): Promise<WeekendLeaveRequest[]>;
  /**
   * Атомарно решает заявку: меняется только PENDING, поэтому из двух решений проходит одно.
   * Автор заявки (`actorId`) решить её не может ни в каком статусе — OWN_REQUEST (BE-182).
   * Одобрить PENDING, возвращение по которой к `now` прошло, нельзя — EXPIRED; отклонить можно (BE-219).
   */
  updateLeaveRequestStatus(
    requestId: string,
    status: LeaveDecision,
    actorId: string,
    now: Date
  ): Promise<LeaveDecisionOutcome>;
  /**
   * Берёт не больше `limit` заявок PENDING, возвращение по которым к `now` прошло, и отклоняет их, не дожидаясь
   * заблокированных. Взято меньше `limit` — других просроченных, кроме `excludedIds`, нет (BE-233).
   * Решённые заявки не меняет; при одновременных вызовах каждую заявку закрывает только один (BE-219).
   */
  closeEndedPendingLeaves(now: Date, limit: number, excludedIds?: string[]): Promise<ClosedLeavesBatch>;
  /** Решения, уведомления о которых не сохранились (BE-257), не больше `limit`. */
  findUnnotifiedDecisions(limit: number): Promise<UnnotifiedDecision[]>;
  markDecisionsNotified(requestIds: string[]): Promise<void>;
  /** Status, check-in time and `campusPresence` come from the latest check-in not older than `checkedInSince`; `hasActiveLeave` is true only during the leave at `now`. */
  getBoardingRoster(checkedInSince: Date, now: Date): Promise<BoardingRosterItem[]>;
  /** Добавляет запись, прежние не трогает. null — ученик не воспитанник пансиона. */
  addDepartureMark(mark: NewDepartureMark): Promise<BoardingDeparture | null>;
  /** От новых к старым. */
  findDepartures(filter: DepartureFilter): Promise<BoardingDeparture[]>;
}

