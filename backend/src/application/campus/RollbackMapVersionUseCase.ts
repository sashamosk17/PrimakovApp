import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";
import {
  IIndoorMapRepository, MAP_VERSION_NO_SNAPSHOT, MAP_VERSION_NOT_FOUND, MAP_VERSION_NOT_PUBLISHED, MapReport, MapRollbackOptions,
} from "../../domain/repositories/IIndoorMapRepository";

const EXPECTED = [MAP_VERSION_NOT_FOUND, MAP_VERSION_NOT_PUBLISHED, MAP_VERSION_NO_SNAPSHOT];

export class RollbackMapVersionUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(id: string, options?: MapRollbackOptions): Promise<Result<MapReport>> {
    const result = await this.repository.rollback(id, options);
    return result.isFailure ? repositoryFailure("Failed to roll back map version", result.error, EXPECTED) : result;
  }
}
