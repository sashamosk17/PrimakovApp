import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IIndoorMapRepository, PublishedFloor } from "../../domain/repositories/IIndoorMapRepository";
import { canSeeDemo, MapViewer, visibleFloorSpaces } from "./indoorVisibility";

export type FloorPlan = Omit<PublishedFloor, "isDemo" | "spaces"> & { spaces: ReturnType<typeof visibleFloorSpaces> };

export class GetFloorPlanUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  /** null — этажа нет или он демонстрационный, а DEMO_MODE выключен. */
  async execute(building: string, level: number, viewer: MapViewer): Promise<Result<FloorPlan | null>> {
    const result = await this.repository.getPublishedFloor(building, level);
    if (result.isFailure) return storageFailure("Failed to get floor plan", result.error);
    const floor = result.value;
    if (!floor || !canSeeDemo(floor, viewer)) return Result.ok(null);
    const { isDemo: _isDemo, ...plan } = floor;
    return Result.ok({ ...plan, spaces: visibleFloorSpaces(floor, viewer) });
  }
}
