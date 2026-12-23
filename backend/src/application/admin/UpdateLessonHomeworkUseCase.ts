import { HomeworkSyncCounts } from "../../domain/repositories/IDeadlineRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";
import { AutoHomeworkSyncUseCase } from "../schedule/AutoHomeworkSyncUseCase";

export interface UpdateLessonHomeworkInput {
  lessonId: string;
  /** null или пустой текст — убрать ДЗ. */
  homeworkDescription: string | null;
}

export interface UpdateLessonHomeworkOutput {
  id: string;
  hasHomework: boolean;
  homeworkDescription: string | null;
  /** null — ДЗ сохранено, а дедлайны не обновились: достаточно повторить запрос. */
  deadlines: HomeworkSyncCounts | null;
}

/** Правка ДЗ существующего урока; дедлайны учеников обновляются следом (BE-256). */
export class UpdateLessonHomeworkUseCase {
  constructor(
    private readonly scheduleRepo: IScheduleRepository,
    private readonly homeworkSync: AutoHomeworkSyncUseCase
  ) {}

  async execute({ lessonId, homeworkDescription }: UpdateLessonHomeworkInput): Promise<Result<UpdateLessonHomeworkOutput>> {
    const description = homeworkDescription?.trim() || null;
    const updated = await this.scheduleRepo.updateHomework(lessonId, description);
    if (updated.isFailure) return Result.fail(updated.error as string);

    const synced = await this.homeworkSync.execute(lessonId);
    return Result.ok({
      id: lessonId,
      hasHomework: description !== null,
      homeworkDescription: description,
      deadlines: synced.isSuccess ? synced.value : null,
    });
  }
}
