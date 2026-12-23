import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Один ответ для чужой, несуществующей и уже закрытой сессии: чужие id не подтверждаем. */
export const SESSION_NOT_FOUND = "Session not found";

export class RevokeSessionUseCase {
  constructor(private readonly sessionRepository: ISessionRepository) {}

  public async execute(userId: string, sessionId: string): Promise<Result<void>> {
    const revoked = await this.sessionRepository.revoke(userId, sessionId, new Date());
    if (revoked.isFailure) {
      return storageFailure("Failed to revoke session", revoked.error);
    }
    return revoked.value ? Result.ok() : Result.fail(SESSION_NOT_FOUND);
  }
}
