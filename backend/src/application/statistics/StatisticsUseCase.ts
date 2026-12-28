import {
  FilterOptions, IStatisticsRepository, RequestStatistics, StatisticsFilter, StudentActivity, TeacherActivity, TeachingRow,
} from "../../domain/repositories/IStatisticsRepository";
import type { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { schoolSheets, StatisticsLanguage, teachingSheets } from "./statisticsSheets";

export interface SchoolStatistics {
  options: FilterOptions;
  requests: RequestStatistics;
  students: StudentActivity;
  teachers: TeacherActivity[];
}

export interface TeacherStatistics {
  options: FilterOptions;
  rows: TeachingRow[];
}

/**
 * Дашборд (BE-297, BE-298). Только то, что есть в БД: посещаемость уроков школа в системе не отмечает.
 */
export class StatisticsUseCase {
  constructor(private readonly statistics: IStatisticsRepository) {}

  async forSchool(filter: StatisticsFilter, now = new Date()): Promise<Result<SchoolStatistics>> {
    const today = moscowDateKey(now);
    const [options, requests, students, teachers] = await Promise.all([
      this.statistics.getOptions(),
      this.statistics.getRequests(filter, now),
      this.statistics.getStudentActivity(filter, today),
      this.statistics.getTeacherActivity(filter, today),
    ]);
    const failed = [options, requests, students, teachers].find(({ isFailure }) => isFailure);
    if (failed) return storageFailure("Failed to get school statistics", failed.error);
    return Result.ok({ options: options.value, requests: requests.value, students: students.value, teachers: teachers.value });
  }

  /** `teacherId` — из токена: чужие классы не попадают в выборку при любом фильтре. */
  async forTeacher(teacherId: string, filter: StatisticsFilter, now = new Date()): Promise<Result<TeacherStatistics>> {
    const [options, rows] = await Promise.all([
      this.statistics.getOptions(teacherId),
      this.statistics.getTeaching(teacherId, filter, moscowDateKey(now)),
    ]);
    const failed = [options, rows].find(({ isFailure }) => isFailure);
    if (failed) return storageFailure("Failed to get teacher statistics", failed.error);
    return Result.ok({ options: options.value, rows: rows.value });
  }

  async exportSchool(filter: StatisticsFilter, language: StatisticsLanguage): Promise<Result<SheetToWrite[]>> {
    const result = await this.forSchool(filter);
    return result.isFailure ? Result.fail(result.error!) : Result.ok(schoolSheets(filter, result.value, language));
  }

  async exportTeacher(teacherId: string, filter: StatisticsFilter, language: StatisticsLanguage): Promise<Result<SheetToWrite[]>> {
    const result = await this.forTeacher(teacherId, filter);
    return result.isFailure ? Result.fail(result.error!) : Result.ok(teachingSheets(filter, result.value.rows, language));
  }
}
