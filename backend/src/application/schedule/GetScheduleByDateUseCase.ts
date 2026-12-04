import { ScheduleService } from "../../domain/services/ScheduleService";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";

/** Расписание по ключу группы на дату. Доступ ограничен на уровне роута (учителя и администрация). */
export class GetScheduleByDateUseCase {
  constructor(private readonly scheduleService: ScheduleService) {}

  public async execute(groupId: string, date: Date): Promise<Result<Schedule | null>> {
    return this.scheduleService.getScheduleByDate(groupId, date);
  }
}
