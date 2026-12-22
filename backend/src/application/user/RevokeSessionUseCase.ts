import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export const SESSION_FORBIDDEN = "Forbidden: Cannot revoke another user's session";

export class RevokeSessionUseCase {
  constructor(private readonly sessionRepository: ISessionRepository) {}

  public async execute(userId: string, sessionId: string): Promise<Result<void>> {
    if (!userId || !sessionId) {
      return Result.fail("User ID and Session ID are required");
    }

    const sessionResult = await this.sessionRepository.findById(sessionId);
    if (sessionResult.isFailure) {
      return storageFailure("Failed to load session", sessionResult.error);
    }

    const session = sessionResult.value;
    if (!session) {
      return Result.fail("Session not found");
    }

    // Security check: ensure session belongs to user
    if (session.userId !== userId) {
      return Result.fail(SESSION_FORBIDDEN);
    }

    const deleted = await this.sessionRepository.delete(sessionId);
    return deleted.isFailure ? storageFailure("Failed to revoke session", deleted.error) : deleted;
  }
}

