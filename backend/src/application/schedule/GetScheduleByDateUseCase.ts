import { ScheduleService } from "../../domain/services/ScheduleService";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { ScheduleAccessPolicy, ScheduleRequester, SCHEDULE_FORBIDDEN } from "./scheduleAccessPolicy";

export class GetScheduleByDateUseCase {
  constructor(
    private readonly scheduleService: ScheduleService,
    private readonly accessPolicy: ScheduleAccessPolicy
  ) {}

  public async execute(groupId: string, date: Date, requester: ScheduleRequester): Promise<Result<Schedule | null>> {
    if (!(await this.accessPolicy.canViewKey(groupId, requester))) {
      return Result.fail(SCHEDULE_FORBIDDEN);
    }
    return this.scheduleService.getScheduleByDate(groupId, date);
  }
}
