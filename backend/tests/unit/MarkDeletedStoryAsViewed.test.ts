import { MarkStoryAsViewedUseCase } from "../../src/application/story/MarkStoryAsViewedUseCase";
import { STORY_NOT_FOUND } from "../../src/domain/repositories/IStoryRepository";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";

const STORY_ID = "5a000000-0000-4000-8000-000000000003";

describe("Просмотр удалённой сторис (BE-216)", () => {
  it("мок отвечает STORY_NOT_FOUND, как Postgres", async () => {
    const repo = new MockStoryRepository();
    await repo.delete(STORY_ID);

    expect((await repo.markAsViewed(STORY_ID, "user-1")).error).toBe(STORY_NOT_FOUND);
  });

  it("удаление между чтением и записью → STORY_NOT_FOUND, а не сбой хранилища", async () => {
    const repo = new MockStoryRepository();
    const read = repo.getById.bind(repo);
    jest.spyOn(repo, "getById").mockImplementationOnce(async (id) => {
      const found = await read(id);
      await repo.delete(id);
      return found;
    });

    const result = await new MarkStoryAsViewedUseCase(repo).execute(STORY_ID, "user-1");

    expect(result.error).toBe(STORY_NOT_FOUND);
  });
});
