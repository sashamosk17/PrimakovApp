import { Schedule } from "../entities/Schedule";
import { Lesson } from "../entities/Lesson";
import { Result } from "../../shared/Result";

export interface IScheduleRepository {
  getScheduleByGroup(groupId: string): Promise<Result<Schedule | null>>;
  getScheduleByDate(groupId: string, date: Date): Promise<Result<Schedule | null>>;
  getScheduleByUserId(userId: string, date: Date): Promise<Result<Schedule | null>>;
  /** Уроки учителя за день во всех классах, по времени начала. */
  getLessonsByTeacher(teacherId: string, date: Date): Promise<Result<Lesson[]>>;
  /** Сбой хранилища — исключение, а не undefined. */
  findById(id: string): Promise<Schedule | undefined>;
  getAll(): Promise<Result<Schedule[]>>;
  save(schedule: Schedule): Promise<Result<void>>;
  update(schedule: Schedule): Promise<Result<void>>;
}
