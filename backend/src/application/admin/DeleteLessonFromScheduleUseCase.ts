import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface DeleteLessonInput {
  scheduleId: string;
  lessonId: string;
}

export class DeleteLessonFromScheduleUseCase {
  constructor(private readonly scheduleRepo: IScheduleRepository) {}

  async execute(input: DeleteLessonInput): Promise<Result<void>> {
    const schedule = await this.scheduleRepo.findById(input.scheduleId);
    if (!schedule) {
      return Result.fail("Schedule not found");
    }

    const lessonExists = schedule.lessons.some((l) => l.id === input.lessonId);
    if (!lessonExists) {
      return Result.fail("Lesson not found in schedule");
    }

    schedule.lessons = schedule.lessons.filter((l) => l.id !== input.lessonId);
    schedule.updatedAt = new Date();

    const updateRes = await this.scheduleRepo.update(schedule);
    if (updateRes.isFailure) {
      return storageFailure("Failed to delete lesson from schedule", updateRes.error);
    }

    return Result.ok();
  }
}
