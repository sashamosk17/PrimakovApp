import { ScheduleService } from "../../domain/services/ScheduleService";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { ScheduleAccessPolicy, ScheduleRequester, SCHEDULE_FORBIDDEN } from "./scheduleAccessPolicy";
import { storageFailure } from "../../shared/storageFailure";

export class GetScheduleByUserIdUseCase {
  constructor(
    private readonly scheduleService: ScheduleService,
    private readonly accessPolicy: ScheduleAccessPolicy
  ) {}

  public async execute(userId: string, date: Date, requester: ScheduleRequester): Promise<Result<Schedule | null>> {
    const access = await this.accessPolicy.canViewUser(userId, requester);
    if (access.isFailure) {
      return storageFailure("Failed to check schedule access", access.error);
    }
    if (!access.value) {
      return Result.fail(SCHEDULE_FORBIDDEN);
    }
    const result = await this.scheduleService.getScheduleByUserId(userId, date);
    return result.isFailure ? storageFailure("Failed to get user schedule", result.error) : result;
  }
}
