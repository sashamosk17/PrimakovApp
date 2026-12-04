import { ScheduleService } from "../../domain/services/ScheduleService";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";

/** Расписание по ключу группы. Доступ ограничен на уровне роута (учителя и администрация). */
export class GetScheduleUseCase {
  constructor(private readonly scheduleService: ScheduleService) {}

  public async execute(groupId: string): Promise<Result<Schedule | null>> {
    return this.scheduleService.getSchedule(groupId);
  }
}
