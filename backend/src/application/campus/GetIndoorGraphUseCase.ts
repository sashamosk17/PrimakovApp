import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IndoorGraph } from "../../domain/entities/IndoorMap";
import { IIndoorMapRepository } from "../../domain/repositories/IIndoorMapRepository";
import { canSeeDemo, MapViewer, visibleGraph } from "./indoorVisibility";

/** Граф проходов всех опубликованных пакетов: маршрут считает приложение. */
export class GetIndoorGraphUseCase {
  constructor(private readonly repository: IIndoorMapRepository) {}

  async execute(viewer: MapViewer): Promise<Result<IndoorGraph>> {
    const result = await this.repository.getPublishedGraphs();
    if (result.isFailure) return storageFailure("Failed to get indoor graph", result.error);
    const graphs = result.value.filter((item) => canSeeDemo(item, viewer)).map((item) => visibleGraph(item.graph, viewer));
    return Result.ok({ nodes: graphs.flatMap((graph) => graph.nodes), edges: graphs.flatMap((graph) => graph.edges) });
  }
}
