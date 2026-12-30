import crypto from "crypto";
import { User } from "../../domain/entities/User";
import { Email } from "../../domain/value-objects/Email";
import { Password } from "../../domain/value-objects/Password";
import { IUserRepository, USER_EMAIL_TAKEN } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { Role } from "../../shared/types";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, BOARDING_STUDENT_ONLY, canAssignRole } from "./userManagementPolicy";
import { assignTemporaryPassword, TemporaryCredentials } from "./temporaryCredentials";

/**
 * Вызывается, если хранилище не подтвердило запись: соединение могло оборваться уже после фиксации,
 * и учётка с этим id могла появиться (BE-243). Не должен бросать.
 */
export type OnCreationUnconfirmed = (userId: string) => Promise<void>;

/** Пароль администратор не задаёт: сервер генерирует временный (ACC-01). */
export interface CreateUserInput {
  email: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  role: Role;
  isActive?: boolean;
  /** Живёт в пансионе; только у ученика (BE-259). */
  isBoarding?: boolean;
  /** Кто создаёт учётку — определяет, какие роли можно выдать. */
  actor: Actor;
  onUnconfirmed?: OnCreationUnconfirmed;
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
    if (input.isBoarding && input.role !== "STUDENT") {
      return Result.fail(BOARDING_STUDENT_ONLY);
    }
    const emailResult = Email.create(input.email);
    if (emailResult.isFailure) {
      return Result.fail(emailResult.error || "Invalid email");
    }

    const existing = await this.userRepo.findByEmail(input.email);
    if (existing.isFailure) {
      return storageFailure("Failed to check email of a new user", existing.error);
    }
    if (existing.value) {
      return Result.fail(USER_EMAIL_TAKEN);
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
    user.middleName = input.middleName || undefined;
    user.isBoarding = input.isBoarding ?? false;
    const credentials = await assignTemporaryPassword(user, now);

    const saveResult = await this.userRepo.save(user);
    if (saveResult.isFailure) {
      // id в серверном логе до журнала: тот пишется в ту же БД и может зависнуть или не записаться
      const failure = repositoryFailure<CreatedUser>(
        `Creation of user ${user.id} is not confirmed`,
        saveResult.error,
        [USER_EMAIL_TAKEN]
      );
      // Занятый email — точный отказ; после любой другой ошибки учётка могла остаться в БД
      if (saveResult.error !== USER_EMAIL_TAKEN) await input.onUnconfirmed?.(user.id);
      return failure;
    }

    return Result.ok({ user, ...credentials });
  }
}
