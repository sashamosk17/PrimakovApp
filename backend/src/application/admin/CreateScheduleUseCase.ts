import { randomUUID } from "crypto";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface CreateScheduleInput {
  groupId: string;
  date: string;
}

export class CreateScheduleUseCase {
  constructor(private readonly scheduleRepo: IScheduleRepository) {}

  async execute(input: CreateScheduleInput): Promise<Result<Schedule>> {
    if (!input.groupId || !input.date) {
      return Result.fail("Group ID and Date are required");
    }

    const targetDate = new Date(input.date);
    const existing = await this.scheduleRepo.getScheduleByDate(input.groupId, targetDate);
    if (existing.isFailure) {
      return storageFailure("Failed to check existing schedule", existing.error);
    }
    if (existing.value) {
      return Result.ok(existing.value);
    }

    const schedule = new Schedule(
      randomUUID(),
      input.groupId,
      targetDate,
      [],
      new Date(),
      new Date()
    );

    const saveRes = await this.scheduleRepo.save(schedule);
    if (saveRes.isFailure) {
      return storageFailure("Failed to create schedule", saveRes.error);
    }

    return Result.ok(schedule);
  }
}

