import { ProcessDeadlineNotificationsUseCase } from "./ProcessDeadlineNotificationsUseCase";
import { describeError } from "../../shared/describeError";

interface TickResult {
  sentCount: number;
  checkedCount: number;
}

export class DeadlineNotificationWorker {
  private timer: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private currentTick: Promise<TickResult> | null = null;
  private stopRequested = false;

  constructor(
    private readonly useCase: ProcessDeadlineNotificationsUseCase,
    private readonly intervalMs: number = 15 * 60 * 1000 // default 15 min
  ) {}

  public start(): void {
    if (this.timer) return;
    this.isRunning = true;
    this.stopRequested = false;
    // Initial run
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
    console.log(`[DeadlineNotificationWorker] Started with interval ${this.intervalMs}ms`);
  }

  /** Ждёт идущий тик: иначе порог занят в журнале, а неудачная отправка его уже не освободит (BE-237). */
  public async stop(): Promise<void> {
    this.stopRequested = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    // Ошибки тика обработаны внутри него, промис не отклоняется
    await this.currentTick;
    console.log("[DeadlineNotificationWorker] Stopped");
  }

  public async tick(referenceTime?: Date): Promise<TickResult> {
    // Тик может длиться дольше интервала (медленная БД, push): второй параллельный запуск пропускаем
    if (this.currentTick) {
      return { sentCount: 0, checkedCount: 0 };
    }

    this.currentTick = this.processDeadlines(referenceTime);
    try {
      return await this.currentTick;
    } finally {
      this.currentTick = null;
    }
  }

  private async processDeadlines(referenceTime?: Date): Promise<TickResult> {
    try {
      const res = await this.useCase.execute({ referenceTime, shouldStop: () => this.stopRequested });
      if (res.isSuccess) {
        if (res.value.sentCount > 0) {
          console.log(
            `[DeadlineNotificationWorker] Dispatched ${res.value.sentCount} push alerts out of ${res.value.checkedCount} pending deadlines.`
          );
        }
        return { sentCount: res.value.sentCount, checkedCount: res.value.checkedCount };
      } else {
        console.error(`[DeadlineNotificationWorker] Failed check: ${res.error}`);
        return { sentCount: 0, checkedCount: 0 };
      }
    } catch (err) {
      console.error("[DeadlineNotificationWorker] Unexpected tick error:", describeError(err));
      return { sentCount: 0, checkedCount: 0 };
    }
  }

  public get active(): boolean {
    return this.isRunning;
  }
}

