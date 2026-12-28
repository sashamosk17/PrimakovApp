import { Result } from "../../shared/Result";

/** Хранилище загруженных файлов. Имя задаёт сервер: от клиента не берётся ничего, кроме байтов. */
export interface IMediaStorage {
  save(name: string, data: Buffer): Promise<Result<void>>;
  /** Суммарный размер всех файлов, байты. */
  totalSize(): Promise<Result<number>>;
  /** Стирает файлы старше `olderThan`, кроме названных в `keep`; возвращает число стёртых. */
  removeExcept(keep: ReadonlySet<string>, olderThan: Date): Promise<Result<number>>;
}
