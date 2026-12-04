import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canManageAccount } from "./userManagementPolicy";

export class AdminUpdateUserStatusUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(id: string, isActive: boolean, actor: Actor): Promise<Result<User>> {
    const userRes = await this.userRepo.findById(id);
    if (userRes.isFailure || !userRes.value) {
      return Result.fail("User not found");
    }

    const user = userRes.value;
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }
    user.toggleActive(isActive);

    const saveRes = await this.userRepo.save(user);
    if (saveRes.isFailure) {
      return Result.fail(saveRes.error || "Failed to update user");
    }

    return Result.ok(user);
  }
}
