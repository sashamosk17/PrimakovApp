import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canManageAccount } from "./userManagementPolicy";

export class AdminDeleteUserUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(id: string, actor: Actor): Promise<Result<void>> {
    const userRes = await this.userRepo.findById(id);
    if (userRes.isFailure || !userRes.value) {
      return Result.fail("User not found");
    }

    const user = userRes.value;
    if (!canManageAccount(actor, user.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }
    if (this.userRepo.delete) {
      return this.userRepo.delete(id);
    }

    user.softDelete();
    return this.userRepo.save(user);
  }
}

