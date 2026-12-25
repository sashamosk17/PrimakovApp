import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { checksumOf } from "../../domain/services/indoor/checkIndoorPackage";
import { parseRoomsFile } from "../../domain/services/indoor/roomsFile";
import { IIndoorMapRepository, MapImportOptions, MapReport } from "../../domain/repositories/IIndoorMapRepository";
import { rejectedReport } from "./ImportIndoorPackageUseCase";

const TITLE = "Список кабинетов";

/** Список кабинетов без геометрии (CSV или JSON): применяется сразу, откат — как у планов. */
export class ImportRoomsUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(content: string, source: string, options: Omit<MapImportOptions, "publish">): Promise<Result<MapReport>> {
    const { rooms, issues } = parseRoomsFile(content);
    if (!rooms) return Result.ok(rejectedReport(TITLE, issues, options.dryRun));

    // Номера строк на содержимое не влияют
    const checksum = checksumOf(rooms.map(({ path: _path, ...room }) => room));
    const result = await this.repository.importVersion({ kind: "rooms", title: TITLE, source, rooms, checksum }, { ...options, publish: true });
    return result.isFailure ? storageFailure("Failed to import rooms", result.error) : result;
  }
}
