import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canManageAccount } from "./userManagementPolicy";
import { assignTemporaryPassword, TemporaryCredentials } from "./temporaryCredentials";

export const USER_NOT_FOUND = "User not found";

/**
 * Сброс пароля администрацией (ACC-01): новый временный пароль, обязательная смена при входе,
 * все прежние сессии пользователя завершаются. Пароли ADMIN/SUPERADMIN сбрасывает только SUPERADMIN.
 */
export class AdminResetPasswordUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(userId: string, actor: Actor): Promise<Result<TemporaryCredentials>> {
    const found = await this.userRepo.findById(userId);
    if (found.isFailure) {
      return Result.fail(found.error || "Failed to load user");
    }
    const user = found.value;
    if (!user) {
      return Result.fail(USER_NOT_FOUND);
    }
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }

    const credentials = await assignTemporaryPassword(user);
    const saved = await this.userRepo.updatePassword(user);
    if (saved.isFailure) {
      return Result.fail(saved.error || "Failed to reset password");
    }
    return Result.ok(credentials);
  }
}
