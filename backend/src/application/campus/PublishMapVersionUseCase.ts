import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";
import { IIndoorMapRepository, MAP_VERSION_NOT_FOUND, MapPublishOptions, MapReport } from "../../domain/repositories/IIndoorMapRepository";

export class PublishMapVersionUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(id: string, options: MapPublishOptions): Promise<Result<MapReport>> {
    const result = await this.repository.publish(id, options);
    return result.isFailure ? repositoryFailure("Failed to publish map version", result.error, [MAP_VERSION_NOT_FOUND]) : result;
  }
}
