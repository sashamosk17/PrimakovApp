import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";

export interface DeleteLessonInput {
  scheduleId: string;
  lessonId: string;
}

export class DeleteLessonFromScheduleUseCase {
  constructor(private readonly scheduleRepo: IScheduleRepository) {}

  async execute(input: DeleteLessonInput): Promise<Result<void>> {
    return this.scheduleRepo.deleteLesson(input.scheduleId, input.lessonId);
  }
}
