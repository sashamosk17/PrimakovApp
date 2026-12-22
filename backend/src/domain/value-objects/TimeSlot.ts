import { Result } from "../../shared/Result";

/** Секунды допустимы: колонка TIME старой схемы отдаёт HH:MM:SS. */
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/** `9:00` → `09:00`: время сравнивается как строки. Неверный формат — null. */
function normalizeTime(value: string): string | null {
  const match = TIME.exec(value);
  return match && `${match[1].padStart(2, "0")}:${match[2]}`;
}

export class TimeSlot {
  private constructor(private readonly _startTime: string, private readonly _endTime: string) {}

  public get startTime(): string {
    return this._startTime;
  }

  public get endTime(): string {
    return this._endTime;
  }

  public static create(startTime: string, endTime: string): Result<TimeSlot> {
    const start = normalizeTime(startTime);
    const end = normalizeTime(endTime);
    if (!start || !end) {
      return Result.fail("Invalid time slot");
    }
    return Result.ok(new TimeSlot(start, end));
  }

  /** Для чтения из БД: неверное время старой строки остаётся как есть, иначе она закрыла бы всё расписание. */
  public static restore(startTime: string, endTime: string): TimeSlot {
    return new TimeSlot(normalizeTime(startTime) ?? startTime, normalizeTime(endTime) ?? endTime);
  }

  public durationMinutes(): number {
    const [sh, sm] = this._startTime.split(":").map(Number);
    const [eh, em] = this._endTime.split(":").map(Number);
    return (eh * 60 + em) - (sh * 60 + sm);
  }

  public overlaps(other: TimeSlot): boolean {
    const thisStart = this._startTime;
    const thisEnd = this._endTime;
    return thisStart < other.endTime && thisEnd > other.startTime;
  }
}
