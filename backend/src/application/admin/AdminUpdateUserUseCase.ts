import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { Email } from "../../domain/value-objects/Email";
import { Role } from "../../shared/types";
import {
  Actor,
  ACCOUNT_MANAGEMENT_FORBIDDEN,
  SELF_ACCOUNT_FORBIDDEN,
  canAssignRole,
  canManageAccount,
  isOwnAccount,
} from "./userManagementPolicy";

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
    const denied = this.denialReason(input, user);
    if (denied) {
      return Result.fail(denied);
    }

    let email = user.email;
    if (input.email) {
      const emailResult = Email.create(input.email);
      if (emailResult.isFailure) {
        return Result.fail(emailResult.error || "Invalid email format");
      }
      email = emailResult.value;
    }

    // Роль и статус пишутся отдельными атомарными запросами до профиля (save() их не трогает):
    // отказ «последний SUPERADMIN» (BE-136) не должен оставить профиль изменённым.
    if (input.role !== undefined && input.role !== user.role) {
      const roleRes = await this.userRepo.setRole(user.id, input.role);
      if (roleRes.isFailure) {
        return Result.fail(roleRes.error || "Failed to update user role");
      }
      user.role = input.role;
    }

    if (input.isActive !== undefined && input.isActive !== user.isActive) {
      const statusRes = await this.userRepo.setActive(user.id, input.isActive);
      if (statusRes.isFailure) {
        return Result.fail(statusRes.error || "Failed to update user status");
      }
      user.toggleActive(input.isActive);
    }

    user.email = email;

    if (input.firstName !== undefined) {
      user.firstName = input.firstName;
    }

    if (input.lastName !== undefined) {
      user.lastName = input.lastName;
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

    return Result.ok(user);
  }

  /**
   * Учётки ADMIN/SUPERADMIN меняет только SUPERADMIN; администратор может править свои данные,
   * но не менять себе роль и не блокировать себя. Новая роль должна быть разрешена для выдачи.
   * Возвращает текст отказа или null.
   */
  private denialReason(input: AdminUpdateUserInput, target: User): string | null {
    const changesRole = input.role !== undefined && input.role !== target.role;
    if (isOwnAccount(input.actor, target.id)) {
      return changesRole || input.isActive === false ? SELF_ACCOUNT_FORBIDDEN : null;
    }
    if (changesRole && !canAssignRole(input.actor, input.role as Role)) {
      return ACCOUNT_MANAGEMENT_FORBIDDEN;
    }
    return canManageAccount(input.actor, target.role) ? null : ACCOUNT_MANAGEMENT_FORBIDDEN;
  }
}
