/** Лайк с именем поставившего — только для администрации (BE-265). */
export interface StoryLike {
  userId: string;
  firstName: string;
  lastName: string;
  role: string;
  groupName?: string;
  likedAt: Date;
}

export interface Story {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  videoUrl?: string;
  /** Трек, который звучит при просмотре: https-ссылка (BE-266). */
  musicUrl?: string;
  createdAt: Date;
  expiresAt: Date;
  viewedBy: string[];
  /** Кто поставил лайк; удалённые учётки не входят (BE-265). */
  likedBy: string[];
  author: string;
  linkUrl?: string;
  linkText?: string;
}
