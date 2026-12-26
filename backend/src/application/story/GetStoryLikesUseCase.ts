import { StoryLike } from "../../domain/entities/Story";
import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { isAvailable, STORY_NOT_FOUND } from "./storyPolicy";

/** Кто поставил лайк. Роль проверяет маршрут: список с именами — только администрации (BE-265). */
export class GetStoryLikesUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(storyId: string): Promise<Result<StoryLike[]>> {
    const story = await this.storyRepository.getById(storyId);
    if (story.isFailure) return storageFailure("Failed to load story", story.error);
    if (!isAvailable(story.value)) return Result.fail(STORY_NOT_FOUND);

    const likes = await this.storyRepository.getLikes(storyId);
    return likes.isFailure ? storageFailure("Failed to get story likes", likes.error) : likes;
  }
}
