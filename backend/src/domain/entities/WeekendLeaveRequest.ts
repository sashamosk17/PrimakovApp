export type LeaveTransportType = "SHUTTLE" | "PARENTS" | "INDEPENDENT";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED";

/** Сколько нерассмотренных непросроченных заявок может быть у ученика одновременно (BE-206). */
export const MAX_ACTIVE_PENDING_LEAVES = 5;

/** Почему новую заявку нельзя сохранить рядом с имеющимися. */
export type LeaveCreationRefusal = "OVERLAPS" | "TOO_MANY_PENDING";

const DAY_MS = 24 * 60 * 60 * 1000;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;

/**
 * Момент времени по строке из заявки. Мобильный клиент шлёт время без часового пояса —
 * считаем его московским, а не временем сервера. Неразбираемая строка — NaN.
 */
function parseLeaveMoment(value: string): number {
  if (LOCAL_DATE.test(value)) return Date.parse(`${value}T00:00:00+03:00`);
  return Date.parse(value.replace(LOCAL_DATE_TIME, "$1T$2+03:00"));
}

/** Полуинтервал отъезда в мс: [выезд, возвращение); дата возвращения без времени — до конца дня. */
export function leavePeriod(departureDate: string, returnDate: string): { start: number; end: number } {
  return {
    start: parseLeaveMoment(departureDate),
    end: parseLeaveMoment(returnDate) + (LOCAL_DATE.test(returnDate) ? DAY_MS : 0),
  };
}

export class WeekendLeaveRequest {
  constructor(
    public readonly id: string,
    public readonly studentId: string,
    public readonly departureDate: string,
    public readonly returnDate: string,
    public readonly transportType: LeaveTransportType,
    public status: LeaveStatus = "PENDING",
    public readonly guardianConfirmed: boolean = false,
    public readonly createdAt: Date = new Date()
  ) {}

  /** Ученик сейчас в отъезде: заявка одобрена, выезд наступил, возвращение — ещё нет. */
  public isActiveAt(now: Date): boolean {
    if (this.status !== "APPROVED") return false;
    const { start, end } = leavePeriod(this.departureDate, this.returnDate);
    return start <= now.getTime() && now.getTime() < end;
  }

  /** Возвращение прошло (граница — как в isActiveAt). Неразбираемая дата прошедшей не считается. */
  public hasEndedBy(now: Date): boolean {
    return leavePeriod(this.departureDate, this.returnDate).end <= now.getTime();
  }

  /** Мешает другой заявке того же ученика: не отклонена и пересекается по времени (встык — можно, BE-154). */
  public conflictsWith(other: WeekendLeaveRequest): boolean {
    if (this.status === "REJECTED" || other.status === "REJECTED") return false;
    const mine = leavePeriod(this.departureDate, this.returnDate);
    const theirs = leavePeriod(other.departureDate, other.returnDate);
    return mine.start < theirs.end && theirs.start < mine.end;
  }

  public toJSON() {
    return {
      id: this.id,
      studentId: this.studentId,
      departureDate: this.departureDate,
      returnDate: this.returnDate,
      transportType: this.transportType,
      status: this.status,
      guardianConfirmed: this.guardianConfirmed,
      createdAt: this.createdAt.toISOString(),
    };
  }
}

/**
 * Проверка новой заявки против остальных заявок того же ученика. Пересечение важнее лимита:
 * повторная отправка той же заявки должна получить ответ о дубле. Просроченность — на момент подачи.
 */
export function leaveCreationRefusal(
  request: WeekendLeaveRequest,
  existing: WeekendLeaveRequest[]
): LeaveCreationRefusal | undefined {
  if (existing.some((leave) => leave.conflictsWith(request))) return "OVERLAPS";
  const activePending = existing.filter((leave) => leave.status === "PENDING" && !leave.hasEndedBy(request.createdAt));
  return activePending.length >= MAX_ACTIVE_PENDING_LEAVES ? "TOO_MANY_PENDING" : undefined;
}
