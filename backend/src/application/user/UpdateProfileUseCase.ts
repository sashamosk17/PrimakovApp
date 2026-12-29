import { IUserRepository, USER_NOT_FOUND } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { isAllowedAvatarUrl, MAX_AVATAR_URL_LENGTH } from "../../domain/validation/userSchemas";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface UpdateProfileInput {
  userId: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  twoFactorEnabled?: boolean;
  /** Пустая строка или null очищает поле, undefined — не меняет. */
  birthDate?: string | null;
  phone?: string | null;
  telegram?: string | null;
  showPhone?: boolean;
  showTelegram?: boolean;
}

const clearedIfEmpty = (value: string | null | undefined): string | null | undefined =>
  value === undefined ? undefined : value?.trim() || null;

export class UpdateProfileUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(input: UpdateProfileInput): Promise<Result<User>> {
    const { userId, firstName, lastName, avatarUrl, twoFactorEnabled, birthDate, phone, telegram, showPhone, showTelegram } = input;

    // Проверяем что хотя бы одно поле передано
    if (
      firstName === undefined &&
      lastName === undefined &&
      avatarUrl === undefined &&
      twoFactorEnabled === undefined &&
      birthDate === undefined &&
      phone === undefined &&
      telegram === undefined &&
      showPhone === undefined &&
      showTelegram === undefined
    ) {
      return Result.fail("At least one field to update must be provided");
    }

    // Валидация firstName
    if (firstName !== undefined) {
      const trimmed = firstName.trim();
      if (trimmed.length === 0) return Result.fail("First name cannot be empty");
      if (trimmed.length > 50)  return Result.fail("First name must not exceed 50 characters");
    }

    // Валидация lastName
    if (lastName !== undefined) {
      const trimmed = lastName.trim();
      if (trimmed.length === 0) return Result.fail("Last name cannot be empty");
      if (trimmed.length > 50)  return Result.fail("Last name must not exceed 50 characters");
    }

    // Валидация avatarUrl
    if (avatarUrl !== undefined && avatarUrl !== null) {
      if (typeof avatarUrl !== "string") {
        return Result.fail("Avatar URL must be a string");
      }
      if (avatarUrl.length > MAX_AVATAR_URL_LENGTH) {
        return Result.fail("Avatar URL / data too large");
      }
      if (!isAllowedAvatarUrl(avatarUrl)) {
        return Result.fail("Avatar must be a base64 data:image (png, jpeg, webp, gif) URL");
      }
    }

    // Пишутся только переданные поля: параллельная смена email, класса или роли не откатывается (BE-139)
    const updated = await this.userRepository.update(userId, {
      firstName: firstName?.trim(),
      lastName: lastName?.trim(),
      avatarUrl,
      twoFactorEnabled,
      birthDate: clearedIfEmpty(birthDate),
      phone: clearedIfEmpty(phone),
      telegram: clearedIfEmpty(telegram),
      showPhone,
      showTelegram,
    });
    if (updated.isFailure && updated.error !== USER_NOT_FOUND) {
      return storageFailure("Failed to update profile", updated.error);
    }
    return updated;
  }
}