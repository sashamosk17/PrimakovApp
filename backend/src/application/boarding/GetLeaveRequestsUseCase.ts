import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { LeaveStatus, WeekendLeaveRequest } from "../../domain/entities/WeekendLeaveRequest";
import { Result } from "../../shared/Result";

export const LEAVE_REQUESTS_READ_FAILED = "Failed to load leave requests";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GetLeaveRequestsInput {
  status?: LeaveStatus;
  /** За сколько последних дней отдавать решённые заявки; PENDING отдаются независимо от давности. */
  days: number;
  limit: number;
}

export class GetLeaveRequestsUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute({ status, days, limit }: GetLeaveRequestsInput): Promise<Result<WeekendLeaveRequest[]>> {
    try {
      const decidedCreatedSince = new Date(this.now().getTime() - days * DAY_MS);
      const requests = await this.boardingRepository.getLeaveRequests({ status, decidedCreatedSince, limit });
      return Result.ok<WeekendLeaveRequest[]>(requests);
    } catch (error) {
      // Текст ошибки БД — только в серверный лог, не в Result (BE-80)
      console.error(`${LEAVE_REQUESTS_READ_FAILED}:`, error);
      return Result.fail(LEAVE_REQUESTS_READ_FAILED);
    }
  }
}
