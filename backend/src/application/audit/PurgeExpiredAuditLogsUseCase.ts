import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuditRetentionOptions {
  retentionDays: number;
  now?: () => Date;
}

/** Удаляет записи журнала аудита (вместе с IP) старше срока хранения. */
export class PurgeExpiredAuditLogsUseCase {
  private readonly retentionDays: number;
  private readonly now: () => Date;

  constructor(private readonly auditRepo: IAuditRepository, options: AuditRetentionOptions) {
    if (!Number.isInteger(options.retentionDays) || options.retentionDays < 1) {
      throw new Error(`Invalid audit retention period: ${options.retentionDays}`);
    }
    this.retentionDays = options.retentionDays;
    this.now = options.now ?? (() => new Date());
  }

  public async execute(): Promise<Result<number>> {
    const cutoff = new Date(this.now().getTime() - this.retentionDays * DAY_MS);
    return this.auditRepo.deleteOlderThan(cutoff);
  }
}
