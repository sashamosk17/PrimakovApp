import { IUserRepository, USER_NOT_FOUND } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { writeManagedAccount } from "./managedAccountWrite";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canManageAccount } from "./userManagementPolicy";
import { assignTemporaryPassword, TemporaryCredentials } from "./temporaryCredentials";

/**
 * Сброс пароля администрацией (ACC-01): новый временный пароль, обязательная смена при входе,
 * все прежние сессии пользователя завершаются. Пароли ADMIN/SUPERADMIN сбрасывает только SUPERADMIN.
 */
export class AdminResetPasswordUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(userId: string, actor: Actor): Promise<Result<TemporaryCredentials>> {
    const found = await this.userRepo.findById(userId);
    if (found.isFailure) {
      return storageFailure("Failed to load user", found.error);
    }
    const user = found.value;
    if (!user) {
      return Result.fail(USER_NOT_FOUND);
    }
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }

    const credentials = await assignTemporaryPassword(user);
    const saved = await writeManagedAccount(this.userRepo, actor, user, "Failed to reset password", (role) =>
      this.userRepo.updatePassword(user, role)
    );
    if (saved.isFailure) {
      return Result.fail(saved.error!);
    }
    return Result.ok(credentials);
  }
}
