import { randomUUID } from "crypto";
import { IMediaStorage } from "../../domain/storage/IMediaStorage";
import { detectImageExtension } from "../../domain/validation/imageFormat";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { STORAGE_FULL, UPLOAD_NOT_CONFIGURED } from "../story/UploadStoryMusicUseCase";

export const UNSUPPORTED_IMAGE = "Only JPG, PNG and WebP images are accepted";

/** Путь, по которому сервер отдаёт фото. */
export const DISH_PHOTO_PATH = "/media/dishes";
/** Имя, которое даёт сервер. Другие имена не отдаются. */
export const DISH_PHOTO_FILE_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const MAX_DISH_PHOTO_BYTES = 5 * 1024 * 1024;
const DEFAULT_QUOTA_BYTES = 500 * 1024 * 1024;

export interface DishPhotoUploadOptions {
  storage: IMediaStorage;
  /** https-адрес сервера, каким его видят приложения; без него ссылку построить не из чего. */
  publicBaseUrl?: string;
  quotaBytes?: number;
}

export class UploadDishPhotoUseCase {
  constructor(private readonly options: DishPhotoUploadOptions) {}

  async execute(data: Buffer | undefined): Promise<Result<{ url: string }>> {
    const { storage, publicBaseUrl, quotaBytes = DEFAULT_QUOTA_BYTES } = this.options;
    if (!publicBaseUrl) return Result.fail(UPLOAD_NOT_CONFIGURED);

    const extension = data && detectImageExtension(data);
    if (!extension) return Result.fail(UNSUPPORTED_IMAGE);

    const size = await storage.totalSize();
    if (size.isFailure) return storageFailure("Failed to save the photo", size.error);
    if (size.value + data.length > quotaBytes) return Result.fail(STORAGE_FULL);

    const name = `${randomUUID()}.${extension}`;
    const saved = await storage.save(name, data);
    if (saved.isFailure) return storageFailure("Failed to save the photo", saved.error);
    return Result.ok({ url: `${publicBaseUrl}${DISH_PHOTO_PATH}/${name}` });
  }
}
