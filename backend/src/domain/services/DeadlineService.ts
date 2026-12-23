import { DEADLINE_NOT_FOUND, IDeadlineRepository } from "../repositories/IDeadlineRepository";
import { Deadline } from "../entities/Deadline";
import { DeadlineStatus } from "../value-objects/DeadlineStatus";
import { Result } from "../../shared/Result";

export { DEADLINE_NOT_FOUND };
export const DEADLINE_LIST_FAILED = "Failed to get deadlines";
export const DEADLINE_CREATE_FAILED = "Failed to create deadline";
export const DEADLINE_UPDATE_FAILED = "Failed to update deadline";

export type CompletionStatus = DeadlineStatus.PENDING | DeadlineStatus.COMPLETED;

export class DeadlineService {
  constructor(private readonly deadlineRepository: IDeadlineRepository) {}

  public async getUserDeadlines(userId: string): Promise<Result<Deadline[]>> {
    return this.deadlineRepository.getByUser(userId);
  }

  public async create(deadline: Deadline): Promise<Result<void>> {
    return this.deadlineRepository.save(deadline);
  }

  public async complete(deadline: Deadline): Promise<Result<void>> {
    return this.deadlineRepository.updateStatus(deadline);
  }

  /**
   * Приводит дедлайн к статусу `target`: повтор запроса ничего не меняет. Без `target` — переключает
   * (старые APK, BE-151). Чужой дедлайн неотличим от несуществующего (не раскрываем факт существования).
   */
  public async setCompletion(
    deadlineId: string,
    ownerId: string,
    target?: CompletionStatus
  ): Promise<Result<Deadline>> {
    const deadline = await this.deadlineRepository.findById(deadlineId);
    if (!deadline || deadline.userId !== ownerId) {
      return Result.fail(DEADLINE_NOT_FOUND);
    }

    const isCompleted = deadline.status === DeadlineStatus.COMPLETED;
    const shouldBeCompleted = target === undefined ? !isCompleted : target === DeadlineStatus.COMPLETED;
    if (shouldBeCompleted === isCompleted) {
      return Result.ok(deadline);
    }

    const changeResult = shouldBeCompleted ? deadline.complete() : deadline.uncomplete();
    if (changeResult.isFailure) {
      return Result.fail(changeResult.error as string);
    }

    const updateResult = await this.deadlineRepository.updateStatus(deadline);
    if (updateResult.isFailure) {
      return Result.fail(updateResult.error === DEADLINE_NOT_FOUND ? DEADLINE_NOT_FOUND : DEADLINE_UPDATE_FAILED);
    }

    return Result.ok(deadline);
  }
}
