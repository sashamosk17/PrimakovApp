/* Общий импорт из Excel: предпросмотр с ошибками по строкам, подтверждение, повтор без дублей. */
import { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { readTable } from "./sheetTable";

export const IMPORT_HAS_ERRORS = "IMPORT_HAS_ERRORS";

export interface ImportError<Code extends string = string> {
  column: string;
  code: Code;
}

export interface ParsedRow<Data> {
  /** Не задан — в строке есть ошибки. */
  data?: Data;
  title: string;
  errors: ImportError[];
}

export interface ImportRow {
  row: number;
  title: string;
  status: "new" | "duplicate" | "error";
  errors: ImportError[];
}

export interface ImportPreview {
  rows: ImportRow[];
  summary: Record<ImportRow["status"], number>;
}

/** Что отличает один импорт от другого. */
export interface ImportSpec<K extends string, Data> {
  columns: Record<K, string>;
  parse(values: Record<K, SheetCell>): ParsedRow<Data>;
  /** Одинаковый ключ — повтор: в базе или выше в файле. */
  keyOf(data: Data): string;
  takenKeys(): Promise<Result<string[]>>;
  create(data: Data, author: string): Promise<Result<{ id: string }>>;
  /** Писать с конца файла: список показывает новые записи первыми, и порядок строк сохраняется. */
  lastRowFirst?: boolean;
}

type Planned<Data> = ImportRow & { data?: Data };

export class SheetImport<K extends string, Data> {
  /** Подтверждения идут по одному: иначе два одновременных не увидят записи друг друга. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly spreadsheet: ISpreadsheet,
    private readonly spec: ImportSpec<K, Data>
  ) {}

  /** Ничего не пишет. */
  public async preview(file: Buffer): Promise<Result<ImportPreview>> {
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
    for (const row of this.spec.lastRowFirst ? [...fresh].reverse() : fresh) {
      const created = await this.spec.create(row.data!, author);
      if (created.isFailure) return Result.fail(created.error!);
      await onCreated(created.value!.id);
    }
    return Result.ok({ created: fresh.length, skipped: plan.value!.length - fresh.length });
  }

  private async plan(file: Buffer): Promise<Result<Planned<Data>[]>> {
    const table = await readTable(this.spreadsheet, file, this.spec.columns);
    if (table.isFailure) return Result.fail(table.error!);

    const stored = await this.spec.takenKeys();
    if (stored.isFailure) return Result.fail(stored.error!);
    const taken = new Set(stored.value!);

    return Result.ok(
      table.value!.map(({ row, values }): Planned<Data> => {
        const { data, title, errors } = this.spec.parse(values);
        if (!data) return { row, title, status: "error", errors };
        const key = this.spec.keyOf(data);
        const status = taken.has(key) ? "duplicate" : "new";
        taken.add(key);
        return { row, title, status, errors, data };
      })
    );
  }
}
