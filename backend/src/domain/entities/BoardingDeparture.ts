/** Отметка сотрудника «уехал / не уехал». Не меняется: исправление — следующая отметка (BE-285). */
export interface NewDepartureMark {
  id: string;
  studentId: string;
  departed: boolean;
  markedBy: string;
  markedAt: Date;
}

export interface BoardingDeparture {
  id: string;
  studentId: string;
  studentName: string;
  /** Класс на момент отметки. */
  groupName: string;
  departed: boolean;
  /** null — учётку сотрудника стёрли. */
  markedBy: string | null;
  markedByName: string | null;
  markedAt: Date;
}

export interface DepartureFilter {
  /** Включительно. */
  since: Date;
  /** Не включительно. */
  before: Date;
  groupName?: string;
  limit: number;
}
