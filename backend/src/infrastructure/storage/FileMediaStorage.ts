import { promises as fs } from "fs";
import path from "path";
import { IMediaStorage } from "../../domain/storage/IMediaStorage";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";

/** Файлы в одном каталоге на диске сервера. Имена задаёт вызывающий код, не клиент. */
export class FileMediaStorage implements IMediaStorage {
  constructor(private readonly dir: string) {}

  async save(name: string, data: Buffer): Promise<Result<void>> {
    const target = path.join(this.dir, name);
    const partial = `${target}.partial`;
    try {
      await fs.mkdir(this.dir, { recursive: true });
      // Оборванная запись не должна отдаваться как готовый файл
      await fs.writeFile(partial, data, { flag: "wx" });
      await fs.rename(partial, target);
      return Result.ok();
    } catch (error) {
      await fs.rm(partial, { force: true }).catch(() => undefined);
      console.error("Error saving media file:", describeError(error));
      return Result.fail("Failed to save media file");
    }
  }

  async totalSize(): Promise<Result<number>> {
    try {
      const files = await this.list();
      return Result.ok(files.reduce((sum, file) => sum + file.size, 0));
    } catch (error) {
      console.error("Error reading media directory:", describeError(error));
      return Result.fail("Failed to read media directory");
    }
  }

  async removeExcept(keep: ReadonlySet<string>, olderThan: Date): Promise<Result<number>> {
    try {
      const unused = (await this.list()).filter((file) => !keep.has(file.name) && file.modified < olderThan);
      await Promise.all(unused.map((file) => fs.rm(path.join(this.dir, file.name), { force: true })));
      return Result.ok(unused.length);
    } catch (error) {
      console.error("Error removing unused media files:", describeError(error));
      return Result.fail("Failed to remove unused media files");
    }
  }

  /** Файлы каталога; каталога ещё нет — пустой список. */
  private async list(): Promise<{ name: string; size: number; modified: Date }[]> {
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const files = await Promise.all(
      names.map(async (name) => {
        try {
          const stat = await fs.stat(path.join(this.dir, name));
          return { name, size: stat.size, modified: stat.mtime };
        } catch (error) {
          // Параллельная загрузка переименовала .partial между readdir и stat
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
          throw error;
        }
      })
    );
    return files.filter((file) => file !== null);
  }
}
