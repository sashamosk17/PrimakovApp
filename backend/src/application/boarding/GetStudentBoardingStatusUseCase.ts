import { IBoardingRepository, StudentBoardingStatus } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { errorMessage } from "../../shared/errorMessage";

export class GetStudentBoardingStatusUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(request: { studentId: string }): Promise<Result<StudentBoardingStatus>> {
    try {
      if (!request.studentId) {
        return Result.fail("Student ID is required");
      }

      const status = await this.boardingRepository.getStudentStatus(request.studentId, this.now());
      return Result.ok<StudentBoardingStatus>(status);
    } catch (err) {
      return Result.fail(errorMessage(err) || "Failed to retrieve student boarding status");
    }
  }
}

