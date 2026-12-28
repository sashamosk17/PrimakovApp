import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { IMediaStorage } from "../../domain/storage/IMediaStorage";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Форма может быть открыта долго: свежий файл ещё не успели привязать к истории. */
const UNUSED_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Стирает файлы, на которые не ссылается ни одна живая история: брошенные формы, заменённые треки,
 * удалённые и истёкшие истории (их нельзя ни показать, ни продлить, BE-161).
 */
/** Имя файла из ссылки; `?…` и `#…` схема допускает, и плеер такую ссылку открывает. */
const fileNameOf = (url: string | undefined): string => url?.split(/[?#]/)[0].split("/").pop() ?? "";

export class PurgeUnusedStoryMusicUseCase {
  constructor(
    private readonly storyRepository: IStoryRepository,
    private readonly storage: IMediaStorage
  ) {}

  public async execute(now = new Date()): Promise<Result<number>> {
    const stories = await this.storyRepository.getAll();
    // Без списка историй не видно, какие файлы заняты: не стираем ничего
    if (stories.isFailure) return storageFailure("Failed to load stories", stories.error);

    const used = new Set(stories.value.map((story) => fileNameOf(story.musicUrl)));
    return this.storage.removeExcept(used, new Date(now.getTime() - UNUSED_GRACE_MS));
  }
}
