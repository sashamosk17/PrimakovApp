import { Result } from "../../shared/Result";

/** Дни по Москве, YYYY-MM-DD, оба включительно. Пустой фильтр — без ограничения. */
export interface StatisticsFilter {
  from: string;
  to: string;
  groupId?: string;
  subject?: string;
}

/** `groupId` — только заявки учеников этого класса; предмет к заявкам не относится. */
export interface RequestStatistics {
  /** Сейчас, независимо от периода. */
  open: number;
  overdue: number;
  created: number;
  completed: number;
  /** По выполненным за период; null — таких нет. */
  averageHours: number | null;
  /** По созданным за период, от частых к редким. */
  byType: { type: string; count: number }[];
  /** Все недели периода, пустые тоже. */
  byWeek: { weekStart: string; created: number; completed: number }[];
}

export interface StudentActivity {
  total: number;
  active: number;
  /** Все дни периода, с которых заходы уже записывались, до сегодняшнего. */
  byDay: { day: string; count: number }[];
  /** Первый день, за который есть данные; null — данных ещё нет. */
  collectedSince: string | null;
}

/** Уроки из расписания по сегодняшний день включительно. */
export interface TeacherActivity {
  teacherId: string;
  teacherName: string;
  activeDays: number;
  lessons: number;
  withHomework: number;
}

export interface TeachingRow {
  groupId: string;
  subject: string;
  lessons: number;
  withHomework: number;
}

export interface FilterOptions {
  groups: string[];
  subjects: string[];
}

export interface IStatisticsRepository {
  /** `teacherId` — только классы и предметы из его уроков. */
  getOptions(teacherId?: string): Promise<Result<FilterOptions>>;
  getRequests(filter: StatisticsFilter, now: Date): Promise<Result<RequestStatistics>>;
  getStudentActivity(filter: StatisticsFilter, today: string): Promise<Result<StudentActivity>>;
  /** По имени. С классом или предметом — только те, кто ведёт такие уроки в периоде. */
  getTeacherActivity(filter: StatisticsFilter, today: string): Promise<Result<TeacherActivity[]>>;
  /** Уроки одного учителя по классам и предметам. */
  getTeaching(teacherId: string, filter: StatisticsFilter, today: string): Promise<Result<TeachingRow[]>>;
  /** Срок хранения заходов. Возвращает число удалённых записей. */
  deleteActivityBefore(day: string): Promise<Result<number>>;
}
