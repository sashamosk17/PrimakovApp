import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetAllSchedulesAdminUseCase {
  constructor(private readonly scheduleRepo: IScheduleRepository) {}

  async execute(): Promise<Result<Schedule[]>> {
    const found = await this.scheduleRepo.getAll();
    return found.isFailure ? storageFailure("Failed to get schedules", found.error) : found;
  }
}

