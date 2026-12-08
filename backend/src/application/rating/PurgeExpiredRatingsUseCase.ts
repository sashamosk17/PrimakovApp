import { IRatingRepository } from "../../domain/repositories/IRatingRepository";
import { Result } from "../../shared/Result";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RatingRetentionOptions {
  retentionDays: number;
  now?: () => Date;
}

/**
 * Удаляет отзывы старше срока хранения. Возраст считается от создания отзыва:
 * модерация и повторная оценка срок не продлевают.
 */
export class PurgeExpiredRatingsUseCase {
  private readonly retentionDays: number;
  private readonly now: () => Date;

  constructor(private readonly ratingRepo: IRatingRepository, options: RatingRetentionOptions) {
    if (!Number.isInteger(options.retentionDays) || options.retentionDays < 1) {
      throw new Error(`Invalid review retention period: ${options.retentionDays}`);
    }
    this.retentionDays = options.retentionDays;
    this.now = options.now ?? (() => new Date());
  }

  public async execute(): Promise<Result<number>> {
    const cutoff = new Date(this.now().getTime() - this.retentionDays * DAY_MS);
    return this.ratingRepo.deleteOlderThan(cutoff);
  }
}
