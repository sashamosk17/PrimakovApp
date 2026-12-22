import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";

export interface RetentionJob {
  name: string;
  execute(): Promise<Result<number>>;
}

/** Имя задачи → число удалённых записей или текст ошибки. */
export type RetentionReport = Record<string, number | string>;

const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Периодически выполняет задачи очистки по срокам хранения (152-ФЗ). */
export class DataRetentionWorker {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;

  constructor(private readonly jobs: RetentionJob[]) {}

  public start(intervalMs = DEFAULT_INTERVAL_MS): void {
    if (this.timer) return;
    const run = () => {
      this.tick().catch((err) => console.error("DataRetentionWorker tick error:", describeError(err)));
    };
    this.timer = setInterval(run, intervalMs);
    if (typeof this.timer.unref === "function") {
      this.timer.unref();
    }
    run();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async tick(): Promise<RetentionReport> {
    if (this.isTicking) return {};
    this.isTicking = true;
    try {
      const report: RetentionReport = {};
      for (const job of this.jobs) {
        report[job.name] = await this.runJob(job);
      }
      return report;
    } finally {
      this.isTicking = false;
    }
  }

  private async runJob(job: RetentionJob): Promise<number | string> {
    try {
      const result = await job.execute();
      if (result.isFailure) {
        console.error(`[DataRetentionWorker] ${job.name} failed: ${result.error}`);
        return result.error ?? "unknown error";
      }
      if (result.value > 0) {
        console.log(`[DataRetentionWorker] ${job.name}: deleted ${result.value} expired records`);
      }
      return result.value;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[DataRetentionWorker] ${job.name} failed: ${message}`);
      return message;
    }
  }
}
