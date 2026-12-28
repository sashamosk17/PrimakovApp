import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { readTable } from "../import/sheetTable";
import { CreateStoryUseCase } from "./CreateStoryUseCase";
import { isAvailable } from "./storyPolicy";
import { parseStoryRow, STORY_IMPORT_COLUMNS, StoryImportData, StoryImportError } from "./storyImportSheet";

export const IMPORT_HAS_ERRORS = "IMPORT_HAS_ERRORS";

export interface StoryImportRow {
  row: number;
  title: string;
  status: "new" | "duplicate" | "error";
  errors: StoryImportError[];
}

export interface StoryImportPreview {
  rows: StoryImportRow[];
  summary: Record<StoryImportRow["status"], number>;
}

type Planned = StoryImportRow & { data?: StoryImportData };

/** Повтор — тот же заголовок и текст у действующей истории или выше в файле. */
const keyOf = (story: { title: string; description: string }): string =>
  JSON.stringify([story.title.trim(), story.description.trim()]);

export class ImportStoriesUseCase {
  /** Подтверждения идут по одному: иначе два одновременных не увидят записи друг друга. */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly createStory: CreateStoryUseCase;

  constructor(
    private readonly storyRepository: IStoryRepository,
    private readonly spreadsheet: ISpreadsheet
  ) {
    this.createStory = new CreateStoryUseCase(storyRepository);
  }

  /** Ничего не пишет. */
  public async preview(file: Buffer): Promise<Result<StoryImportPreview>> {
    const plan = await this.plan(file);
    if (plan.isFailure) return Result.fail(plan.error!);

    const summary = { new: 0, duplicate: 0, error: 0 };
    const rows = plan.value!.map(({ data: _data, ...row }) => {
      summary[row.status] += 1;
      return row;
    });
    return Result.ok({ rows, summary });
  }

  /** Добавляет новые строки; при ошибке хотя бы в одной не пишет ничего. */
  public execute(
    file: Buffer,
    author: string,
    onCreated: (id: string) => Promise<void>
  ): Promise<Result<{ created: number; skipped: number }>> {
    const run = this.queue.then(() => this.write(file, author, onCreated));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(
    file: Buffer,
    author: string,
    onCreated: (id: string) => Promise<void>
  ): Promise<Result<{ created: number; skipped: number }>> {
    const plan = await this.plan(file);
    if (plan.isFailure) return Result.fail(plan.error!);
    if (plan.value!.some((row) => row.status === "error")) return Result.fail(IMPORT_HAS_ERRORS);

    const fresh = plan.value!.filter((row) => row.status === "new");
    // С конца файла: в приложении новые истории идут первыми, и порядок строк сохраняется
    for (const row of [...fresh].reverse()) {
      const created = await this.createStory.execute({ ...row.data!, author });
      if (created.isFailure) return Result.fail(created.error!);
      await onCreated(created.value!.id);
    }
    return Result.ok({ created: fresh.length, skipped: plan.value!.length - fresh.length });
  }

  private async plan(file: Buffer): Promise<Result<Planned[]>> {
    const table = await readTable(this.spreadsheet, file, STORY_IMPORT_COLUMNS);
    if (table.isFailure) return Result.fail(table.error!);

    const stored = await this.storyRepository.getAll();
    if (stored.isFailure) return storageFailure("Failed to get stories", stored.error);
    const taken = new Set(stored.value!.filter((story) => isAvailable(story)).map(keyOf));

    return Result.ok(
      table.value!.map(({ row, values }): Planned => {
        const { data, title, errors } = parseStoryRow(values);
        if (!data) return { row, title, status: "error", errors };
        const key = keyOf(data);
        const status = taken.has(key) ? "duplicate" : "new";
        taken.add(key);
        return { row, title, status, errors, data };
      })
    );
  }
}
