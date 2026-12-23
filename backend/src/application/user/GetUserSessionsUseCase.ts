import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Контракт `UserSession` мобильного приложения. */
export interface UserSessionView {
  id: string;
  userId: string;
  device: string;
  platform: string;
  /** IP и место не хранятся. Пустая строка, а не пропуск поля: вместо него приложение подставит выдуманные значения. */
  ipAddress: "";
  location: "";
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export class GetUserSessionsUseCase {
  constructor(private readonly sessionRepository: ISessionRepository) {}

  /** currentSessionId — `jti` токена запроса; у токенов, выданных до BE-164, его нет, и текущая не помечается. */
  public async execute(userId: string, currentSessionId?: string): Promise<Result<UserSessionView[]>> {
    const result = await this.sessionRepository.findActiveByUserId(userId, new Date());
    if (result.isFailure) {
      return storageFailure("Failed to get sessions", result.error);
    }
    return Result.ok(
      result.value.map((session) => ({
        id: session.id,
        userId: session.userId,
        device: session.device,
        platform: session.platform,
        ipAddress: "" as const,
        location: "" as const,
        lastActiveAt: session.lastActiveAt.toISOString(),
        createdAt: session.createdAt.toISOString(),
        isCurrent: session.id === currentSessionId,
      }))
    );
  }
}
