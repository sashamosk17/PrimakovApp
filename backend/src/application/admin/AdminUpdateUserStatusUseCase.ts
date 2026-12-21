import { IUserRepository, LAST_SUPERADMIN, USER_NOT_FOUND } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, SELF_ACCOUNT_FORBIDDEN, canManageAccount, isOwnAccount } from "./userManagementPolicy";

export class AdminUpdateUserStatusUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(id: string, isActive: boolean, actor: Actor): Promise<Result<User>> {
    const userRes = await this.userRepo.findById(id);
    if (userRes.isFailure) {
      return storageFailure("Failed to load user", userRes.error);
    }
    if (!userRes.value) {
      return Result.fail(USER_NOT_FOUND);
    }

    const user = userRes.value;
    if (!isActive && isOwnAccount(actor, user.id)) {
      return Result.fail(SELF_ACCOUNT_FORBIDDEN);
    }
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }
    // Атомарно меняем только статус: блокировку не откатит параллельное обновление профиля
    const saveRes = await this.userRepo.setActive(user.id, isActive);
    if (saveRes.isFailure) {
      return repositoryFailure("Failed to update user status", saveRes.error, [LAST_SUPERADMIN, USER_NOT_FOUND]);
    }
    user.toggleActive(isActive);

    return Result.ok(user);
  }
}
