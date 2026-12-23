import { Story } from "../../domain/entities/Story";
import { Role } from "../../shared/types";

export { STORY_NOT_FOUND } from "../../domain/repositories/IStoryRepository";
export const STORY_FORBIDDEN = "You can only manage your own stories";

/** Кто меняет сторис (из JWT). */
export interface StoryActor {
  userId: string;
  role: Role;
}

/** Истёкшая сторис нигде не показывается — для клиента её нет, как и удалённой (BE-161). */
export function isAvailable(story: Story | null, now = new Date()): story is Story {
  return story !== null && story.expiresAt.getTime() > now.getTime();
}

/** Администрация управляет любыми сторис, остальные — только своими (BE-135). */
export function canManageStory(actor: StoryActor, story: Story): boolean {
  if (actor.role === "ADMIN" || actor.role === "SUPERADMIN") return true;
  return Boolean(story.author) && story.author === actor.userId;
}
