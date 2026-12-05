import crypto from "crypto";
import { User } from "../../domain/entities/User";
import { Email } from "../../domain/value-objects/Email";
import { Password } from "../../domain/value-objects/Password";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canAssignRole } from "./userManagementPolicy";
import { assignTemporaryPassword, TemporaryCredentials } from "./temporaryCredentials";

/** Пароль администратор не задаёт: сервер генерирует временный (ACC-01). */
export interface CreateUserInput {
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  isActive?: boolean;
  /** Кто создаёт учётку — определяет, какие роли можно выдать. */
  actor: Actor;
}

export interface CreatedUser extends TemporaryCredentials {
  user: User;
}

export class AdminCreateUserUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(input: CreateUserInput): Promise<Result<CreatedUser>> {
    if (!canAssignRole(input.actor, input.role)) {
      return Result.fail(ACCOUNT_MANAGEMENT_FORBIDDEN);
    }
    const emailResult = Email.create(input.email);
    if (emailResult.isFailure) {
      return Result.fail(emailResult.error || "Invalid email");
    }

    const existing = await this.userRepo.findByEmail(input.email);
    if (existing.isSuccess && existing.value) {
      return Result.fail("User with this email already exists");
    }

    const now = new Date();
    const user = new User(
      crypto.randomUUID(),
      emailResult.value!,
      // Заменяется временным паролем ниже; пустой хеш не совпадает ни с одним паролем
      Password.fromHash(""),
      input.firstName,
      input.lastName,
      input.role,
      now,
      now,
      input.isActive !== undefined ? input.isActive : true
    );
    const credentials = await assignTemporaryPassword(user, now);

    const saveResult = await this.userRepo.save(user);
    if (saveResult.isFailure) {
      return Result.fail(saveResult.error || "Failed to save user");
    }

    return Result.ok({ user, ...credentials });
  }
}
