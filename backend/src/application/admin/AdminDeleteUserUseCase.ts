import { IUserRepository, LAST_SUPERADMIN, USER_NOT_FOUND } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, SELF_ACCOUNT_FORBIDDEN, canManageAccount, isOwnAccount } from "./userManagementPolicy";

export class AdminDeleteUserUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(id: string, actor: Actor): Promise<Result<void>> {
    const userRes = await this.userRepo.findById(id);
    if (userRes.isFailure) {
      return storageFailure("Failed to load user", userRes.error);
    }
    if (!userRes.value) {
      return Result.fail(USER_NOT_FOUND);
    }

    const user = userRes.value;
    if (isOwnAccount(actor, user.id)) {
      return Result.fail(SELF_ACCOUNT_FORBIDDEN);
    }
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }
    const deleted = await this.userRepo.delete(id);
    return deleted.isFailure
      ? repositoryFailure("Failed to delete user", deleted.error, [LAST_SUPERADMIN, USER_NOT_FOUND])
      : deleted;
  }
}

