import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { isAvailable, STORY_NOT_FOUND } from "./storyPolicy";

/** Ставит или снимает лайк. Повтор — успех без изменений: клиент может безопасно повторить запрос (BE-265). */
export class SetStoryLikeUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(storyId: string, userId: string, liked: boolean): Promise<Result<void>> {
    const story = await this.storyRepository.getById(storyId);
    if (story.isFailure) return storageFailure("Failed to load story", story.error);
    if (!isAvailable(story.value)) return Result.fail(STORY_NOT_FOUND);

    const saved = await this.storyRepository.setLike(storyId, userId, liked);
    // Удалили между чтением и записью: это 404, а не сбой хранилища
    if (saved.error === STORY_NOT_FOUND) return saved;
    return saved.isFailure ? storageFailure("Failed to change story like", saved.error) : saved;
  }
}
