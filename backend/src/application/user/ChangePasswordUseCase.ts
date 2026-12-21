import { IUserRepository, USER_NOT_FOUND } from "../../domain/repositories/IUserRepository";
import { Password } from "../../domain/value-objects/Password";
import { passwordPolicySchema } from "../../domain/validation/passwordPolicy";
import { issueAuthToken, TEMPORARY_PASSWORD_EXPIRED } from "../../domain/services/AuthService";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordOutput {
  /** Новый токен: старые токены пользователя после смены пароля отозваны. */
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
      return Result.fail("Current password is incorrect");
    }
    if (await user.verify(newPassword)) {
      return Result.fail("New password must be different from the current password");
    }

    user.changePassword(await Password.create(newPassword));

    const saveResult = await this.userRepository.updatePassword(user);
    if (saveResult.isFailure) {
      if (saveResult.error === USER_NOT_FOUND) return Result.fail(USER_NOT_FOUND);
      return storageFailure("Failed to save new password", saveResult.error);
    }

    return Result.ok({ token: issueAuthToken(user) });
  }
}
