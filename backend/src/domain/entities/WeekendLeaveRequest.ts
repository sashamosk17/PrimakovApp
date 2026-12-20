export type LeaveTransportType = "SHUTTLE" | "PARENTS" | "INDEPENDENT";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED";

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

  /** Ученик сейчас в отъезде: заявка одобрена, выезд наступил, возвращение — ещё нет (дата без времени — до конца дня). */
  public isActiveAt(now: Date): boolean {
    if (this.status !== "APPROVED") return false;
    const departure = parseLeaveMoment(this.departureDate);
    const returns = parseLeaveMoment(this.returnDate) + (LOCAL_DATE.test(this.returnDate) ? DAY_MS : 0);
    return departure <= now.getTime() && now.getTime() < returns;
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

