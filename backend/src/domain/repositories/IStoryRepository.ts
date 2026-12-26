import { Story, StoryLike } from "../entities/Story";
import { Result } from "../../shared/Result";

export const STORY_NOT_FOUND = "Story not found";

export interface IStoryRepository {
  getAll(): Promise<Result<Story[]>>;
  getById(id: string): Promise<Result<Story | null>>;
  /**
   * Создаёт или обновляет сторис. Просмотры существующей не меняет: их пишет только markAsViewed (BE-160), лайки — только setLike.
   * Сторис уже удалена — Result.fail(STORY_NOT_FOUND), запись не меняется (BE-179).
   */
  save(story: Story): Promise<Result<void>>;
  /** Мягкое удаление; false — сторис нет или она уже удалена (BE-161). */
  delete(id: string): Promise<Result<boolean>>;
  /** Повторный просмотр — успех без новой записи; сторис нет или она удалена — Result.fail(STORY_NOT_FOUND) (BE-216). */
  markAsViewed(storyId: string, userId: string): Promise<Result<void>>;
  /** Ставит или снимает лайк; повтор — успех без изменений. Лайк удалённой — Result.fail(STORY_NOT_FOUND) (BE-265). */
  setLike(storyId: string, userId: string, liked: boolean): Promise<Result<void>>;
  /** Лайки сторис, новые первыми, без удалённых учёток. */
  getLikes(storyId: string): Promise<Result<StoryLike[]>>;
}
