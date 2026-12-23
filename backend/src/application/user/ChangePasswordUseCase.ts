import { IUserRepository, USER_NOT_FOUND, USER_PASSWORD_CHANGED } from "../../domain/repositories/IUserRepository";
import { UserSession } from "../../domain/entities/UserSession";
import { Password } from "../../domain/value-objects/Password";
import { passwordPolicySchema } from "../../domain/validation/passwordPolicy";
import { issueAuthToken, TEMPORARY_PASSWORD_EXPIRED } from "../../domain/services/AuthService";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

const WRONG_PASSWORD = "Current password is incorrect";

export interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
  /** Для подписи устройства у новой сессии. */
  userAgent?: string;
}

export interface ChangePasswordOutput {
  /** Новый токен: старые токены и сессии пользователя после смены пароля закрыты. */
  token: string;
}

export class ChangePasswordUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(input: ChangePasswordInput): Promise<Result<ChangePasswordOutput>> {
    const { userId, currentPassword, newPassword } = input;

    const policy = passwordPolicySchema.safeParse(newPassword);
    if (!policy.success) {
      return Result.fail(policy.error.issues[0].message);
    }

    const userResult = await this.userRepository.findById(userId);
    if (userResult.isFailure) {
      return storageFailure("Failed to load user for password change", userResult.error);
    }
    const user = userResult.value;
    if (!user) {
      return Result.fail(USER_NOT_FOUND);
    }

    if (user.isTemporaryPasswordExpired()) {
      return Result.fail(TEMPORARY_PASSWORD_EXPIRED);
    }
    if (!(await user.verify(currentPassword))) {
      return Result.fail(WRONG_PASSWORD);
    }
    if (await user.verify(newPassword)) {
      return Result.fail("New password must be different from the current password");
    }

    const previousHash = user.password.hash;
    user.changePassword(await Password.create(newPassword));

    // Пароль и новая сессия пишутся вместе: при сбое прежние пароль и сессии остаются в силе
    const session = UserSession.start(user.id, input.userAgent);
    const saveResult = await this.userRepository.updatePassword(user, undefined, { previousHash, session });
    if (saveResult.isFailure) {
      if (saveResult.error === USER_NOT_FOUND) return Result.fail(USER_NOT_FOUND);
      // Пароль сменили или сбросили после проверки: введённый текущий пароль уже неверен
      if (saveResult.error === USER_PASSWORD_CHANGED) return Result.fail(WRONG_PASSWORD);
      return storageFailure("Failed to save new password", saveResult.error);
    }

    return Result.ok({ token: issueAuthToken(user, session) });
  }
}
