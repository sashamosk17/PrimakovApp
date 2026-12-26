import { Story } from "../../domain/entities/Story";
import { Role } from "../../shared/types";
import { StoryActor } from "./storyPolicy";

const COUNT_ROLES: readonly Role[] = ["TEACHER", "ADMIN", "SUPERADMIN"];

/** Сторис в ответе API: без автора и без id других зрителей (BE-97). */
export interface StoryView extends Omit<Story, "author" | "likedBy"> {
  viewed: boolean;
  /** Только свой id или пусто: поле читают установленные версии приложения. */
  viewedBy: string[];
  /** Поставил ли лайк сам зритель (BE-265). */
  liked: boolean;
  /** Число просмотров и лайков — только учителям и администрации. */
  viewCount?: number;
  likeCount?: number;
}

/** Поля перечислены явно: новое поле сущности не попадёт в ответ само. */
export function toStoryView(story: Story, viewer: StoryActor): StoryView {
  const viewed = story.viewedBy.includes(viewer.userId);
  return {
    id: story.id,
    title: story.title,
    description: story.description,
    imageUrl: story.imageUrl,
    videoUrl: story.videoUrl,
    musicUrl: story.musicUrl,
    linkUrl: story.linkUrl,
    linkText: story.linkText,
    createdAt: story.createdAt,
    expiresAt: story.expiresAt,
    viewed,
    viewedBy: viewed ? [viewer.userId] : [],
    liked: story.likedBy.includes(viewer.userId),
    ...(COUNT_ROLES.includes(viewer.role) && {
      viewCount: story.viewedBy.length,
      likeCount: story.likedBy.length,
    }),
  };
}
