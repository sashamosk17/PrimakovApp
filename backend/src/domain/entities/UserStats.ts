export interface UserStatsProps {
  userId: string;
  gpa: number | null;
  attendanceRate: number | null;
  totalLessons: number | null;
  completedDeadlines: number;
  pendingDeadlines: number;
}

/** `null` — данных для показателя нет: клиент его не показывает (BE-165). */
export class UserStats {
  constructor(
    public readonly userId: string,
    public readonly gpa: number | null,
    public readonly attendanceRate: number | null,
    public readonly totalLessons: number | null,
    public readonly completedDeadlines: number,
    public readonly pendingDeadlines: number
  ) {}

  public toJSON() {
    return {
      userId: this.userId,
      gpa: this.gpa,
      attendanceRate: this.attendanceRate,
      totalLessons: this.totalLessons,
      completedDeadlines: this.completedDeadlines,
      pendingDeadlines: this.pendingDeadlines,
    };
  }
}

