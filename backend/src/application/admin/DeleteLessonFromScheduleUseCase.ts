import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";
import { AutoHomeworkSyncUseCase } from "../schedule/AutoHomeworkSyncUseCase";

export interface DeleteLessonInput {
  scheduleId: string;
  lessonId: string;
}

export class DeleteLessonFromScheduleUseCase {
  constructor(
    private readonly scheduleRepo: IScheduleRepository,
    private readonly homeworkSync?: AutoHomeworkSyncUseCase
  ) {}

  async execute({ scheduleId, lessonId }: DeleteLessonInput): Promise<Result<void>> {
    const deleted = await this.scheduleRepo.deleteLesson(scheduleId, lessonId);
    if (deleted.isFailure) return Result.fail(deleted.error as string);

    // Удалённый урок мог быть сроком предыдущего ДЗ (BE-256)
    await this.homeworkSync?.resyncPrevious(scheduleId, deleted.value.subject);
    return Result.ok();
  }
}
