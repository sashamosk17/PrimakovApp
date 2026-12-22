import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { canManageStory, isAvailable, StoryActor, STORY_FORBIDDEN, STORY_NOT_FOUND } from "./storyPolicy";
import { storageFailure } from "../../shared/storageFailure";

export class DeleteStoryUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(id: string, actor: StoryActor): Promise<Result<void>> {
    if (!id || id.trim().length === 0) {
      return Result.fail("Story ID is required");
    }

    const existingResult = await this.storyRepository.getById(id);
    if (existingResult.isFailure) {
      return storageFailure("Failed to load story", existingResult.error);
    }
    if (!isAvailable(existingResult.value)) {
      return Result.fail(STORY_NOT_FOUND);
    }
    if (!canManageStory(actor, existingResult.value)) {
      return Result.fail(STORY_FORBIDDEN);
    }

    const deleted = await this.storyRepository.delete(id);
    if (deleted.isFailure) {
      return storageFailure("Failed to delete story", deleted.error);
    }
    // false — сторис удалил параллельный запрос
    return deleted.value ? Result.ok() : Result.fail(STORY_NOT_FOUND);
  }
}
