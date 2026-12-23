import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { LeaveStatus, WeekendLeaveRequest } from "../../domain/entities/WeekendLeaveRequest";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";

export const LEAVE_REQUESTS_READ_FAILED = "Failed to load leave requests";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GetLeaveRequestsInput {
  status?: LeaveStatus;
  /** За сколько последних дней отдавать решённые заявки; на PENDING не действует. */
  days: number;
  limit: number;
}

export class GetLeaveRequestsUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** Без `status` PENDING с прошедшим возвращением скрыты (BE-183); увидеть их можно по `status=PENDING`. */
  public async execute({ status, days, limit }: GetLeaveRequestsInput): Promise<Result<WeekendLeaveRequest[]>> {
    try {
      const now = this.now();
      const requests = await this.boardingRepository.getLeaveRequests({
        status,
        decidedCreatedSince: new Date(now.getTime() - days * DAY_MS),
        pendingReturnAfter: status ? undefined : now,
        limit,
      });
      return Result.ok<WeekendLeaveRequest[]>(requests);
    } catch (error) {
      // Текст ошибки БД — только в серверный лог, не в Result (BE-80)
      console.error(`${LEAVE_REQUESTS_READ_FAILED}:`, describeError(error));
      return Result.fail(LEAVE_REQUESTS_READ_FAILED);
    }
  }
}
