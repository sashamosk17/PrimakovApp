import { Story, StoryLike } from "../../../domain/entities/Story";
import { IStoryRepository, STORY_NOT_FOUND } from "../../../domain/repositories/IStoryRepository";
import { Result } from "../../../shared/Result";

type Person = Pick<StoryLike, "firstName" | "lastName" | "role" | "groupName">;

export class MockStoryRepository implements IStoryRepository {
  private stories: Story[] = [];
  private readonly likes = new Map<string, { userId: string; likedAt: Date }[]>();
  /** Мягко удалённые: save не создаёт их заново, как и в Postgres (BE-179). */
  private readonly deletedIds = new Set<string>();

  /** `people` — кого вернёт getLikes; остальных, как удалённые учётки в Postgres, он пропускает. */
  constructor(private readonly people: ReadonlyMap<string, Person> = new Map()) {
    this.initializeTestData();
  }

  private initializeTestData(): void {
    const today = new Date();

    this.stories = [
      {
        id: "5a000000-0000-4000-8000-000000000001",
        title: "День открытых дверей",
        description: "Посетите наше школьное мероприятие",
        imageUrl: "https://via.placeholder.com/400x300?text=Open+Day",
        author: "admin",
        createdAt: new Date(today.getTime() - 1 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(today.getTime() + 6 * 24 * 60 * 60 * 1000),
        viewedBy: ["user-1", "user-2"],
        likedBy: [],
      },
      {
        id: "5a000000-0000-4000-8000-000000000002",
        title: "Научная конференция",
        description: "Ученики представляют свои проекты",
        imageUrl: "https://via.placeholder.com/400x300?text=Science+Fair",
        author: "teacher-1",
        createdAt: new Date(today.getTime() - 2 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(today.getTime() + 5 * 24 * 60 * 60 * 1000),
        viewedBy: ["user-1"],
        likedBy: [],
      },
      {
        id: "5a000000-0000-4000-8000-000000000003",
        title: "Спортивный турнир",
        description: "Соревнования по волейболу и баскетболу",
        imageUrl: "https://via.placeholder.com/400x300?text=Sports",
        author: "teacher-2",
        createdAt: today,
        expiresAt: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
        viewedBy: [],
        likedBy: [],
      },
      {
        id: "5a000000-0000-4000-8000-000000000004",
        title: "Концерт музыки",
        description: "Выступление школьного оркестра",
        videoUrl: "https://example.com/video.mp4",
        author: "admin",
        createdAt: new Date(today.getTime() - 3 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(today.getTime() + 4 * 24 * 60 * 60 * 1000),
        viewedBy: ["user-2", "user-3"],
        likedBy: [],
      },
      {
        id: "5a000000-0000-4000-8000-000000000005",
        title: "Благоустройство кампуса",
        description: "Помощь в озеленении школьного двора",
        imageUrl: "https://via.placeholder.com/400x300?text=Cleanup",
        author: "admin",
        createdAt: new Date(today.getTime() - 4 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000),
        viewedBy: ["user-1", "user-2", "user-3"],
        likedBy: [],
      },
      {
        id: "5a000000-0000-4000-8000-000000000006",
        title: "30-я юбилейная конференция «Санкт-Петербургская Модель ООН»",
        description: "Торжественное мероприятие, посвященное 30-летию конференции",
        imageUrl: "assets/images/primakov_stories.jpeg",
        author: "admin",
        createdAt: new Date(today.getTime() - 1 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(today.getTime() + 6 * 24 * 60 * 60 * 1000),
        viewedBy: [],
        likedBy: [],
        linkUrl: "https://primakov.school/news/yubileynaya-konferentsiya-sankt-model-oon-",
        linkText: "30-я юбилейная конференция «Санкт-Петербургская Модель ООН»",
      },
      {
        id: "5a000000-0000-4000-8000-000000000007",
        title: "Встреча, после которой космос уже не кажется далёким",
        description: "Уникальная встреча с представителями космической отрасли",
        imageUrl: "assets/images/primakov_strories2.jpeg",
        author: "admin",
        createdAt: today,
        expiresAt: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
        viewedBy: [],
        likedBy: [],
        linkUrl: "https://primakov.school/news/vstrecha-posle-kotoroy-kosmos-uzhe-ne-kazhetsya-dalyokim",
        linkText: "Встреча, после которой космос уже не кажется далёким",
      },
    ];
  }

  async getAll(): Promise<Result<Story[]>> {
    const now = new Date();
    const activeStories = this.stories.filter((s) => s.expiresAt > now);
    return Result.ok(activeStories);
  }

  async getById(id: string): Promise<Result<Story | null>> {
    const story = this.stories.find((s) => s.id === id);
    return Result.ok(story || null);
  }

  async save(story: Story): Promise<Result<void>> {
    if (this.deletedIds.has(story.id)) return Result.fail(STORY_NOT_FOUND);
    const index = this.stories.findIndex((s) => s.id === story.id);
    if (index >= 0) {
      this.stories[index] = { ...story, viewedBy: this.stories[index].viewedBy, likedBy: this.stories[index].likedBy };
    } else {
      this.stories.push(story);
    }
    return Result.ok();
  }

  async delete(id: string): Promise<Result<boolean>> {
    if (!this.stories.some((s) => s.id === id)) return Result.ok(false);
    this.stories = this.stories.filter((s) => s.id !== id);
    this.deletedIds.add(id);
    return Result.ok(true);
  }

  async setLike(storyId: string, userId: string, liked: boolean): Promise<Result<void>> {
    const story = this.stories.find((s) => s.id === storyId);
    if (!story) return liked ? Result.fail(STORY_NOT_FOUND) : Result.ok();
    const others = (this.likes.get(storyId) ?? []).filter((like) => like.userId !== userId);
    if (liked && story.likedBy.includes(userId)) return Result.ok();
    this.likes.set(storyId, liked ? [{ userId, likedAt: new Date() }, ...others] : others);
    story.likedBy = this.likes.get(storyId)!.map((like) => like.userId);
    return Result.ok();
  }

  async getLikes(storyId: string): Promise<Result<StoryLike[]>> {
    return Result.ok(
      (this.likes.get(storyId) ?? []).flatMap((like) => {
        const person = this.people.get(like.userId);
        return person ? [{ ...person, ...like }] : [];
      })
    );
  }

  async markAsViewed(storyId: string, userId: string): Promise<Result<void>> {
    const story = this.stories.find((s) => s.id === storyId);
    if (!story) return Result.fail(STORY_NOT_FOUND);
    if (!story.viewedBy.includes(userId)) {
      story.viewedBy.push(userId);
    }
    return Result.ok();
  }
}
