import { SubjectGradeSummary } from "../../domain/entities/SubjectGradeSummary";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { normalizeGradeText } from "../../domain/services/gradeReplacement";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { schoolYear } from "./importedGradeId";

/** Занятия, которые добавляет только `seed:demo` для карты и расписания кабинетов: это не учебные предметы. */
const DEMO_LESSON_PREFIX = "Демо: ";

export interface GetStudentGradesRequest {
  studentId: string;
  period?: string;
}

/** Оценки ученика и остальные предметы его класса из расписания учебного года — с пустым списком оценок (FL-75). */
export class GetStudentGradesUseCase {
  constructor(
    private readonly gradeRepository: IGradeRepository,
    private readonly scheduleRepository: IScheduleRepository,
    private readonly userRepository: IUserRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(
    request: GetStudentGradesRequest
  ): Promise<Result<SubjectGradeSummary[]>> {
    try {
      if (!request.studentId) {
        return Result.fail("Student ID is required");
      }

      const [graded, subjects] = await Promise.all([
        this.gradeRepository.getStudentSummary(request.studentId, request.period),
        this.getClassSubjects(request.studentId),
      ]);
      if (subjects.isFailure) {
        return storageFailure("Failed to retrieve student subjects", subjects.error);
      }

      return Result.ok<SubjectGradeSummary[]>([...graded, ...withoutGrades(subjects.value, graded)]);
    } catch (err) {
      return storageFailure("Failed to retrieve student grades", err);
    }
  }

  private async getClassSubjects(studentId: string): Promise<Result<string[]>> {
    const user = await this.userRepository.findById(studentId);
    if (user.isFailure) return Result.fail(user.error as string);
    if (user.value?.role !== "STUDENT" || !user.value.groupName) return Result.ok([]);

    const year = schoolYear(this.now());
    return this.scheduleRepository.getGroupSubjects(user.value.groupName, `${year}-09-01`, `${year + 1}-08-31`);
  }
}

/** Предметы без оценок по алфавиту; регистр и лишние пробелы в названии не важны, как при импорте. */
function withoutGrades(subjects: string[], graded: SubjectGradeSummary[]): SubjectGradeSummary[] {
  const seen = new Set(graded.map((summary) => normalizeGradeText(summary.subjectName)));
  const rest: SubjectGradeSummary[] = [];
  for (const subject of [...subjects].sort((a, b) => a.localeCompare(b, "ru"))) {
    const key = normalizeGradeText(subject);
    if (!key || seen.has(key) || subject.startsWith(DEMO_LESSON_PREFIX)) continue;
    seen.add(key);
    rest.push(new SubjectGradeSummary(subject.trim()));
  }
  return rest;
}
