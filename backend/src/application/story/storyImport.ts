import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import type { ImportSpec } from "../import/SheetImport";
import { CreateStoryUseCase } from "./CreateStoryUseCase";
import { isAvailable } from "./storyPolicy";
import { parseStoryRow, STORY_IMPORT_COLUMNS, StoryImportColumn, StoryImportData } from "./storyImportSheet";

/** Повтор — тот же заголовок и текст у действующей истории или выше в файле. */
const keyOf = (story: { title: string; description: string }): string =>
  JSON.stringify([story.title.trim(), story.description.trim()]);

export function storyImport(repository: IStoryRepository): ImportSpec<StoryImportColumn, StoryImportData> {
  const createStory = new CreateStoryUseCase(repository);
  return {
    columns: STORY_IMPORT_COLUMNS,
    parse: parseStoryRow,
    keyOf,
    takenKeys: async () => {
      const stored = await repository.getAll();
      if (stored.isFailure) return storageFailure("Failed to get stories", stored.error);
      return Result.ok(stored.value!.filter((story) => isAvailable(story)).map(keyOf));
    },
    create: (data, author) => createStory.execute({ ...data, author }),
    lastRowFirst: true,
  };
}
