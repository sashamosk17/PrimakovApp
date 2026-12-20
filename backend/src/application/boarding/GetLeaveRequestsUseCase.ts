import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { WeekendLeaveRequest } from "../../domain/entities/WeekendLeaveRequest";
import { Result } from "../../shared/Result";

export const LEAVE_REQUESTS_READ_FAILED = "Failed to load leave requests";

export class GetLeaveRequestsUseCase {
  constructor(private readonly boardingRepository: IBoardingRepository) {}

  public async execute(): Promise<Result<WeekendLeaveRequest[]>> {
    try {
      return Result.ok<WeekendLeaveRequest[]>(await this.boardingRepository.getLeaveRequests());
    } catch (error) {
      // Текст ошибки БД — только в серверный лог, не в Result (BE-80)
      console.error(`${LEAVE_REQUESTS_READ_FAILED}:`, error);
      return Result.fail(LEAVE_REQUESTS_READ_FAILED);
    }
  }
}
