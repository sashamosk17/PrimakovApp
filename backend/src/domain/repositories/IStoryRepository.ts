import { Story } from "../entities/Story";
import { Result } from "../../shared/Result";

export interface IStoryRepository {
  getAll(): Promise<Result<Story[]>>;
  getById(id: string): Promise<Result<Story | null>>;
  /** Создаёт или обновляет сторис. Просмотры существующей не меняет: их пишет только markAsViewed (BE-160). */
  save(story: Story): Promise<Result<void>>;
  delete(id: string): Promise<Result<void>>;
  markAsViewed(storyId: string, userId: string): Promise<Result<void>>;
}
