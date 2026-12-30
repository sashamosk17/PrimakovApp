import {
  IUserRepository,
  LAST_SUPERADMIN,
  USER_EMAIL_TAKEN,
  USER_NOT_FOUND,
  USER_ROLE_CHANGED,
} from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { Email } from "../../domain/value-objects/Email";
import { Role } from "../../shared/types";
import {
  Actor,
  ACCOUNT_MANAGEMENT_FORBIDDEN,
  BOARDING_STUDENT_ONLY,
  SELF_ACCOUNT_FORBIDDEN,
  canAssignRole,
  canManageAccount,
  isOwnAccount,
} from "./userManagementPolicy";

export interface AdminUpdateUserInput {
  userId: string;
  firstName?: string;
  lastName?: string;
  middleName?: string | null;
  email?: string;
  role?: Role;
  groupName?: string;
  isActive?: boolean;
  /** Живёт в пансионе; только у ученика (BE-259). */
  isBoarding?: boolean;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  actor: Actor;
}

const UPDATE_REFUSALS = [LAST_SUPERADMIN, USER_EMAIL_TAKEN, USER_NOT_FOUND, USER_ROLE_CHANGED];

export class AdminUpdateUserUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(input: AdminUpdateUserInput): Promise<Result<User>> {
    const userRes = await this.userRepo.findById(input.userId);
    if (userRes.isFailure) {
      return storageFailure("Failed to load user", userRes.error);
    }
    if (!userRes.value) {
      return Result.fail(USER_NOT_FOUND);
    }

    const user = userRes.value;
    const denied = this.denialReason(input, user);
    if (denied) {
      return Result.fail(denied);
    }

    const staysStudent = (input.role ?? user.role) === "STUDENT";
    if (input.isBoarding && !staysStudent) {
      return Result.fail(BOARDING_STUDENT_ONLY);
    }

    let email: string | undefined;
    if (input.email) {
      const emailResult = Email.create(input.email);
      if (emailResult.isFailure) {
        return Result.fail(emailResult.error || "Invalid email format");
      }
      email = emailResult.value.value;
    }

    // Один запрос только с переданными полями: отказ не оставляет частичных изменений, а параллельная
    // правка других полей не откатывается. Права проверены по user.role — запись требует ту же роль (BE-139).
    const updated = await this.userRepo.update(
      user.id,
      {
        email,
        firstName: input.firstName,
        lastName: input.lastName,
        middleName: input.middleName,
        role: input.role,
        // Форма присылает и прежний статус: не пишем его, чтобы не снять параллельную блокировку
        isActive: input.isActive === user.isActive ? undefined : input.isActive,
        groupName: input.groupName,
        // Бывший ученик в пансионе не живёт
        isBoarding: user.role === "STUDENT" && !staysStudent ? false : input.isBoarding,
        birthDate: input.birthDate,
        phone: input.phone,
        telegram: input.telegram,
      },
      user.role
    );
    return updated.isFailure ? repositoryFailure("Failed to update user", updated.error, UPDATE_REFUSALS) : updated;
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
