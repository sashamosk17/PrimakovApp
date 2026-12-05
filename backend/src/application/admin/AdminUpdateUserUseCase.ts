import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { Email } from "../../domain/value-objects/Email";
import { Role } from "../../shared/types";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canAssignRole, canManageAccount } from "./userManagementPolicy";

export interface AdminUpdateUserInput {
  userId: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: Role;
  groupName?: string;
  isActive?: boolean;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  actor: Actor;
}

export class AdminUpdateUserUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(input: AdminUpdateUserInput): Promise<Result<User>> {
    const userRes = await this.userRepo.findById(input.userId);
    if (userRes.isFailure || !userRes.value) {
      return Result.fail("User not found");
    }

    const user = userRes.value;
    if (!this.isAllowed(input, user)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }

    if (input.email) {
      const emailResult = Email.create(input.email);
      if (emailResult.isFailure) {
        return Result.fail(emailResult.error || "Invalid email format");
      }
      user.email = emailResult.value;
    }

    if (input.firstName !== undefined) {
      user.firstName = input.firstName;
    }

    if (input.lastName !== undefined) {
      user.lastName = input.lastName;
    }

    if (input.role !== undefined) {
      user.role = input.role;
    }

    if (input.groupName !== undefined) {
      user.groupName = input.groupName;
    }

    if (input.birthDate !== undefined) {
      user.birthDate = input.birthDate;
    }

    if (input.phone !== undefined) {
      user.phone = input.phone;
    }

    if (input.telegram !== undefined) {
      user.telegram = input.telegram;
    }

    user.updatedAt = new Date();

    const saveRes = await this.userRepo.save(user);
    if (saveRes.isFailure) {
      return Result.fail(saveRes.error || "Failed to update user");
    }

    // Статус пишется отдельным атомарным запросом (save() его не трогает)
    if (input.isActive !== undefined && input.isActive !== user.isActive) {
      const statusRes = await this.userRepo.setActive(user.id, input.isActive);
      if (statusRes.isFailure) {
        return Result.fail(statusRes.error || "Failed to update user status");
      }
      user.toggleActive(input.isActive);
    }

    return Result.ok(user);
  }

  /**
   * Учётки ADMIN/SUPERADMIN меняет только SUPERADMIN; администратор может править свои данные,
   * но не свою роль. Новая роль должна быть разрешена для выдачи.
   */
  private isAllowed(input: AdminUpdateUserInput, target: User): boolean {
    const changesRole = input.role !== undefined && input.role !== target.role;
    if (changesRole) {
      return canManageAccount(input.actor, target.role) && canAssignRole(input.actor, input.role as Role);
    }
    const isSelf = input.actor.userId === target.id;
    return isSelf || canManageAccount(input.actor, target.role);
  }
}
