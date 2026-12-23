import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DeletedUserRetentionOptions {
  retentionDays: number;
  now?: () => Date;
}

/**
 * Окончательно удаляет учётки, мягко удалённые дольше срока хранения назад.
 * Личные записи удаляются вместе с учёткой, общие (заявки, объявления, баллы Домов, аудит) обезличиваются (BE-68).
 */
export class PurgeDeletedUsersUseCase {
  private readonly retentionDays: number;
  private readonly now: () => Date;

  constructor(private readonly userRepo: IUserRepository, options: DeletedUserRetentionOptions) {
    if (!Number.isInteger(options.retentionDays) || options.retentionDays < 1) {
      throw new Error(`Invalid deleted user retention period: ${options.retentionDays}`);
    }
    this.retentionDays = options.retentionDays;
    this.now = options.now ?? (() => new Date());
  }

  public async execute(): Promise<Result<number>> {
    const cutoff = new Date(this.now().getTime() - this.retentionDays * DAY_MS);
    return this.userRepo.purgeDeletedBefore(cutoff);
  }
}
