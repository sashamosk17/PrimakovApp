import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { ImportIssue } from "../../domain/entities/IndoorMap";
import { checkIndoorPackage } from "../../domain/services/indoor/checkIndoorPackage";
import { IIndoorMapRepository, MapImportOptions, MapReport } from "../../domain/repositories/IIndoorMapRepository";

/** Отчёт о файле, который не прошёл проверку: до БД дело не дошло. */
export function rejectedReport(title: string, issues: ImportIssue[], dryRun: boolean): MapReport {
  return {
    ok: false, dryRun, package: "", title, versionId: null, status: null, created: false,
    content: { buildings: 0, floors: 0, spaces: 0, rooms: 0 },
    rooms: { created: 0, updated: 0, deactivated: 0, unlinked: 0 },
    issues,
  };
}

/** Загрузка пакета планов. Отказ по содержимому — `ok: false` в отчёте, а не ошибка Result. */
export class ImportIndoorPackageUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(raw: unknown, options: MapImportOptions): Promise<Result<MapReport>> {
    const { package: pkg, checksum, issues } = checkIndoorPackage(raw);
    if (!pkg || !checksum) return Result.ok(rejectedReport("Пакет планов", issues, options.dryRun));

    const result = await this.repository.importVersion({ kind: "plan", package: pkg, checksum }, options);
    if (result.isFailure) return storageFailure("Failed to import indoor package", result.error);
    return Result.ok({ ...result.value, issues: [...issues, ...result.value.issues] });
  }
}
