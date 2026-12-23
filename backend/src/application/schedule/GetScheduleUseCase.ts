import { ScheduleService } from "../../domain/services/ScheduleService";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Расписание по ключу группы. Доступ ограничен на уровне роута (учителя и администрация). */
export class GetScheduleUseCase {
  constructor(private readonly scheduleService: ScheduleService) {}

  public async execute(groupId: string): Promise<Result<Schedule | null>> {
    const result = await this.scheduleService.getSchedule(groupId);
    return result.isFailure ? storageFailure("Failed to get schedule", result.error) : result;
  }
}
