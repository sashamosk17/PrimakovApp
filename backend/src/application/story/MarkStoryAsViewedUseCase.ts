import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class MarkStoryAsViewedUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(storyId: string, userId: string): Promise<Result<void>> {
    const storyResult = await this.storyRepository.getById(storyId);
    if (storyResult.isFailure) {
      return storageFailure("Failed to load story", storyResult.error);
    }
    if (!storyResult.value) {
      return Result.fail("Story not found");
    }

    const marked = await this.storyRepository.markAsViewed(storyId, userId);
    return marked.isFailure ? storageFailure("Failed to mark story as viewed", marked.error) : marked;
  }
}
