import { UserStats } from "../../domain/entities/UserStats";
import { SubjectGradeSummary } from "../../domain/entities/SubjectGradeSummary";
import { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { DeadlineStatus } from "../../domain/value-objects/DeadlineStatus";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetUserStatsUseCase {
  constructor(
    private readonly gradeRepository: IGradeRepository,
    private readonly deadlineRepository: IDeadlineRepository
  ) {}

  public async execute(userId: string): Promise<Result<UserStats>> {
    if (!userId) {
      return Result.fail("User ID is required");
    }

    try {
      const [subjects, deadlines] = await Promise.all([
        this.gradeRepository.getStudentSummary(userId),
        this.deadlineRepository.getByUser(userId),
      ]);
      if (deadlines.isFailure) {
        return storageFailure("Failed to load deadlines for user stats", deadlines.error);
      }

      const countByStatus = (status: DeadlineStatus) => deadlines.value.filter((d) => d.status === status).length;

      return Result.ok(
        new UserStats(
          userId,
          averageOfSubjects(subjects),
          null, // посещаемость нигде не учитывается
          null, // число проведённых уроков нигде не учитывается
          countByStatus(DeadlineStatus.COMPLETED),
          countByStatus(DeadlineStatus.PENDING)
        )
      );
    } catch (error) {
      return storageFailure("Failed to get user stats", error);
    }
  }
}

/** Среднее средних баллов по предметам, как на экране оценок в приложении; нет оценок — null. */
function averageOfSubjects(subjects: SubjectGradeSummary[]): number | null {
  if (subjects.length === 0) return null;
  const total = subjects.reduce((sum, subject) => sum + subject.averageScore, 0);
  return Math.round((total / subjects.length) * 100) / 100;
}
