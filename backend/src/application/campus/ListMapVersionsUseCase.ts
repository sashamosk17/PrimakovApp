import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IIndoorMapRepository, MapVersionSummary } from "../../domain/repositories/IIndoorMapRepository";

export class ListMapVersionsUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(): Promise<Result<MapVersionSummary[]>> {
    const result = await this.repository.listVersions();
    return result.isFailure ? storageFailure("Failed to list map versions", result.error) : result;
  }
}
