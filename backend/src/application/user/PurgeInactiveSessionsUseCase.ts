import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { Result } from "../../shared/Result";

/** Удаляет истёкшие и отозванные сессии (BE-164): их токены без записи тоже не принимаются. */
export class PurgeInactiveSessionsUseCase {
  constructor(
    private readonly sessionRepository: ISessionRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(): Promise<Result<number>> {
    return this.sessionRepository.deleteInactive(this.now());
  }
}
