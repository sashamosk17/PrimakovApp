import { randomUUID } from "crypto";
import { IMediaStorage } from "../../domain/storage/IMediaStorage";
import { detectAudioExtension } from "../../domain/validation/audioFormat";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { DEFAULT_STORY_MUSIC_QUOTA_BYTES, STORY_MUSIC_PATH } from "./storyMusicFiles";

export const UNSUPPORTED_AUDIO = "Only MP3 and M4A audio files are accepted";
export const UPLOAD_NOT_CONFIGURED = "File upload is not configured on the server";
export const STORAGE_FULL = "No space left for uploaded files";

export interface StoryMusicUploadOptions {
  storage: IMediaStorage;
  /** https-адрес сервера, каким его видят приложения; без него ссылку построить не из чего. */
  publicBaseUrl?: string;
  quotaBytes?: number;
}

export class UploadStoryMusicUseCase {
  constructor(private readonly options: StoryMusicUploadOptions) {}

  public async execute(data: Buffer | undefined): Promise<Result<{ url: string }>> {
    const { storage, publicBaseUrl, quotaBytes = DEFAULT_STORY_MUSIC_QUOTA_BYTES } = this.options;
    if (!publicBaseUrl) return Result.fail(UPLOAD_NOT_CONFIGURED);

    const extension = data ? detectAudioExtension(data) : null;
    if (!data || !extension) return Result.fail(UNSUPPORTED_AUDIO);

    const size = await storage.totalSize();
    if (size.isFailure) return storageFailure("Failed to save the file", size.error);
    if (size.value + data.length > quotaBytes) return Result.fail(STORAGE_FULL);

    const name = `${randomUUID()}.${extension}`;
    const saved = await storage.save(name, data);
    if (saved.isFailure) return storageFailure("Failed to save the file", saved.error);

    return Result.ok({ url: `${publicBaseUrl}${STORY_MUSIC_PATH}/${name}` });
  }
}
