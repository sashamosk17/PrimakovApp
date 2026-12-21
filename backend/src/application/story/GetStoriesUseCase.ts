import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Story } from "../../domain/entities/Story";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetStoriesUseCase {
  constructor(private readonly storyRepository: IStoryRepository) {}

  public async execute(): Promise<Result<Story[]>> {
    const result = await this.storyRepository.getAll();
    return result.isFailure ? storageFailure("Failed to get stories", result.error) : result;
  }
}
