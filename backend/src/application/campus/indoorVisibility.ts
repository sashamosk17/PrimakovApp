import { IndoorGraph, SpaceAccess } from "../../domain/entities/IndoorMap";
import { PublishedFloor, PublishedFloorSpace } from "../../domain/repositories/IIndoorMapRepository";
import { Role } from "../../shared/types";

export interface MapViewer {
  role: Role;
  demoMode: boolean;
}

/** Служебные помещения видят все, кроме учеников. */
export const canSeeStaff = (viewer: MapViewer): boolean => viewer.role !== "STUDENT";
export const canSeeDemo = (item: { isDemo: boolean }, viewer: MapViewer): boolean => !item.isDemo || viewer.demoMode;
export const canSeeAccess = (item: { access: SpaceAccess }, viewer: MapViewer): boolean => item.access !== "staff" || canSeeStaff(viewer);
export const isRoomVisible = (room: { access: SpaceAccess; isDemo: boolean }, viewer: MapViewer): boolean =>
  canSeeAccess(room, viewer) && canSeeDemo(room, viewer);

/** Без узлов служебных помещений и рёбер к ним; внутренний признак `staff` убирается для всех. */
export function visibleGraph(graph: IndoorGraph, viewer: MapViewer): IndoorGraph {
  const nodes = graph.nodes.filter((node) => canSeeStaff(viewer) || !node.staff).map(({ staff: _staff, ...node }) => node);
  const ids = new Set(nodes.map((node) => node.id));
  return { nodes, edges: graph.edges.filter((edge) => ids.has(edge.a) && ids.has(edge.b)) };
}

/** Служебное помещение остаётся безымянным контуром: ключ заменён, в нём бывает номер кабинета. */
export function visibleFloorSpaces(floor: PublishedFloor, viewer: MapViewer): (PublishedFloorSpace | Omit<PublishedFloorSpace, "access">)[] {
  let restricted = 0;
  return floor.spaces.map((space) => {
    if (canSeeAccess(space, viewer)) return space;
    const { polygon, holes } = space;
    return { key: `restricted:${++restricted}`, type: "service", polygon, ...(holes && { holes }), doors: [] };
  });
}
