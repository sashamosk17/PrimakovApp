import { randomUUID } from "crypto";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface CreateScheduleInput {
  groupId: string;
  date: string;
}

/** Повторный запрос на тот же класс и день возвращает уже созданное расписание (BE-171). */
export class CreateScheduleUseCase {
  constructor(private readonly scheduleRepo: IScheduleRepository) {}

  async execute(input: CreateScheduleInput): Promise<Result<Schedule>> {
    if (!input.groupId || !input.date) {
      return Result.fail("Group ID and Date are required");
    }

    const targetDate = new Date(input.date);
    const schedule = new Schedule(
      randomUUID(),
      input.groupId,
      targetDate,
      [],
      new Date(),
      new Date()
    );

    const created = await this.scheduleRepo.createIfAbsent(schedule);
    return created.isFailure ? storageFailure("Failed to create schedule", created.error) : created;
  }
}

