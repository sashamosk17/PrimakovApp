import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { AvatarImage, isSafeAvatar, parseAvatar } from "../../domain/validation/avatarImage";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { Viewer, isPrivilegedViewer } from "./contactVisibility";

export const AVATAR_NOT_FOUND = "User photo not found";

/** Фото профиля отдельно от списков (BE-254). Видимость — как у самого профиля. */
export class GetUserAvatarUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(targetUserId: string, viewer: Viewer): Promise<Result<AvatarImage>> {
    const found = await this.userRepository.findById(targetUserId);
    if (found.isFailure) return storageFailure("Failed to load user photo", found.error);

    const user = found.value;
    const isVisible = user && (user.isActive || isPrivilegedViewer(viewer));
    const image = isVisible && user.avatarUrl ? parseAvatar(user.avatarUrl) : null;
    // Фото, сохранённые до BE-255, при записи не проверялись
    return image && isSafeAvatar(image) ? Result.ok(image) : Result.fail(AVATAR_NOT_FOUND);
  }
}
