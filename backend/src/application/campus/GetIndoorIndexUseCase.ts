import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IIndoorMapRepository, PublishedBuilding, PublishedSpace } from "../../domain/repositories/IIndoorMapRepository";
import { NodePlace, Point } from "../../domain/entities/IndoorMap";
import { canSeeAccess, canSeeDemo, canSeeStaff, MapViewer } from "./indoorVisibility";

export interface IndoorIndex {
  buildings: (PublishedBuilding & { isDemo: boolean; versionId: string })[];
  spaces: Omit<PublishedSpace, "access">[];
  places: IndoorPlace[];
}

/** Вход или калитка; `id` — узел графа проходов. */
export interface IndoorPlace extends NodePlace {
  id: string;
  at: Point;
  building?: string;
  isDemo: boolean;
}

/** Корпуса, этажи и помещения для поиска — без геометрии. */
export class GetIndoorIndexUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(viewer: MapViewer): Promise<Result<IndoorIndex>> {
    const result = await this.repository.getPublishedMaps();
    if (result.isFailure) return storageFailure("Failed to get indoor index", result.error);
    const maps = result.value.filter((map) => canSeeDemo(map, viewer));
    return Result.ok({
      buildings: maps.flatMap(({ buildings, isDemo, versionId }) => buildings.map((building) => ({ ...building, isDemo, versionId }))),
      spaces: maps.flatMap((map) => map.spaces).filter((space) => canSeeAccess(space, viewer)).map(({ access: _access, ...space }) => space),
      places: maps.flatMap(({ places, isDemo }) => places
        .filter((node) => !node.staff || canSeeStaff(viewer))
        .map(({ id, at, building, place }) => ({ id, at, ...(building !== undefined && { building }), ...place, isDemo }))),
    });
  }
}
