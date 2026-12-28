import { IDishRepository } from "../../domain/repositories/IDishRepository";
import { IMediaStorage } from "../../domain/storage/IMediaStorage";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Форма может быть открыта долго: свежее фото ещё не успели привязать к блюду. */
const UNUSED_GRACE_MS = 24 * 60 * 60 * 1000;

const fileNameOf = (url: string): string => url.split(/[?#]/)[0].split("/").pop() ?? "";

/** Стирает фото, на которые не ссылается ни список блюд, ни меню. */
export class PurgeUnusedDishPhotosUseCase {
  constructor(
    private readonly dishes: IDishRepository,
    private readonly storage: IMediaStorage
  ) {}

  async execute(now = new Date()): Promise<Result<number>> {
    const urls = await this.dishes.getImageUrls();
    // Без списка не видно, какие файлы заняты: не стираем ничего
    if (urls.isFailure) return storageFailure("Failed to load dish photos", urls.error);
    return this.storage.removeExcept(new Set(urls.value.map(fileNameOf)), new Date(now.getTime() - UNUSED_GRACE_MS));
  }
}
