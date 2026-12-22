import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { isAvailable, STORY_NOT_FOUND } from "./storyPolicy";

export class MarkStoryAsViewedUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(storyId: string, userId: string): Promise<Result<void>> {
    const storyResult = await this.storyRepository.getById(storyId);
    if (storyResult.isFailure) {
      return storageFailure("Failed to load story", storyResult.error);
    }
    if (!isAvailable(storyResult.value)) {
      return Result.fail(STORY_NOT_FOUND);
    }

    const marked = await this.storyRepository.markAsViewed(storyId, userId);
    // Удалили между чтением и записью: это 404, а не сбой хранилища (BE-216)
    if (marked.error === STORY_NOT_FOUND) return marked;
    return marked.isFailure ? storageFailure("Failed to mark story as viewed", marked.error) : marked;
  }
}
