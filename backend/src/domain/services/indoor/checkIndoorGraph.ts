import { importError, importWarning, ImportIssue, IndoorBuilding, IndoorFloor, IndoorGraph, IndoorNode, IndoorSpace, Point } from "../../entities/IndoorMap";
import { Box, boxesTouch, boxOf, crossesWall, distanceToRing, distanceToSegment, doorSegment, insideRing, ringSegments, Segment, wallSeparates } from "./geometry";

const DOOR_TOLERANCE = 0.15;
/** Дверь служебного помещения: узел на его границе. */
const STAFF_DOOR_TOLERANCE = 0.3;

interface FloorIndex {
  floor: IndoorFloor;
  spaces: Map<string, IndoorSpace>;
  walls: { segment: Segment; box: Box }[];
  doors: Segment[];
}

const floorKey = (building: string, level: number) => `${level}/${building}`;
const isOutdoor = (node: IndoorNode) => node.building === undefined;
const sameFloor = (a: IndoorNode, b: IndoorNode) => a.building === b.building && a.level === b.level;

type Rings = Pick<IndoorSpace, "polygon" | "holes">;
const spaceRings = (space: Rings): Point[][] => [space.polygon, ...(space.holes ?? [])];
const insideSpace = (at: Point, space: Rings): boolean =>
  insideRing(at, space.polygon) && !space.holes?.some((hole) => insideRing(at, hole));
const distanceToWalls = (at: Point, space: Rings): number => Math.min(...spaceRings(space).map((ring) => distanceToRing(at, ring)));

function indexFloors(buildings: readonly IndoorBuilding[]): Map<string, FloorIndex> {
  const index = new Map<string, FloorIndex>();
  for (const building of buildings) {
    for (const floor of building.floors) {
      const rings = [...floor.outline, ...floor.holes, ...floor.spaces.flatMap(spaceRings)];
      index.set(floorKey(building.code, floor.level), {
        floor,
        spaces: new Map(floor.spaces.map((space) => [space.key, space])),
        walls: rings.flatMap(ringSegments).map((segment) => ({ segment, box: boxOf([...segment]) })),
        doors: floor.spaces.flatMap((space) => space.doors.map(doorSegment)),
      });
    }
  }
  return index;
}

class GraphCheck {
  readonly issues: ImportIssue[] = [];
  private readonly nodes = new Map<string, IndoorNode>();
  private readonly neighbours = new Map<string, IndoorNode[]>();
  private readonly floors: Map<string, FloorIndex>;

  constructor(private readonly buildings: readonly IndoorBuilding[], private readonly graph: IndoorGraph) {
    this.floors = indexFloors(buildings);
  }

  run(): IndoorGraph {
    this.graph.nodes.forEach((node, index) => this.checkNode(node, `graph.nodes[${index}]`));
    this.graph.edges.forEach((_, index) => this.checkEdge(index));
    this.graph.nodes.forEach((node, index) => this.checkWallNode(node, `graph.nodes[${index}]`));
    this.warnUnreachable();
    return markStaffNodes(this.graph, this.staffSpaces());
  }

  private error(code: string, path: string, message: string) {
    this.issues.push(importError(code, path, message));
  }

  private floorOf(node: IndoorNode): FloorIndex | undefined {
    return node.building === undefined || node.level === undefined ? undefined : this.floors.get(floorKey(node.building, node.level));
  }

  private checkNode(node: IndoorNode, path: string) {
    if (this.nodes.has(node.id)) return this.error("duplicate_node", `${path}.id`, `Узел «${node.id}» уже описан`);
    this.nodes.set(node.id, node);
    if (node.place && node.space !== undefined) {
      this.error("place_in_space", `${path}.place`, `Узел «${node.id}»: место на карте не может быть помещением`);
    }
    const floor = this.floorOf(node);
    if (!floor) {
      if (node.building === undefined && node.level === undefined && node.space === undefined) return;
      return this.error("unknown_floor", path, `Узел «${node.id}»: нет такого корпуса и этажа (building и level задаются вместе)`);
    }
    if (node.space === undefined) return;
    const space = floor.spaces.get(node.space);
    if (!space) return this.error("unknown_space", `${path}.space`, `Помещения «${node.space}» нет на этаже`);
    if (!insideSpace(node.at, space) && distanceToWalls(node.at, space) > DOOR_TOLERANCE) {
      this.error("node_outside_space", `${path}.at`, `Узел «${node.id}» вне помещения «${node.space}»`);
    }
  }

  private checkEdge(index: number) {
    const edge = this.graph.edges[index];
    const path = `graph.edges[${index}]`;
    const [a, b] = [this.nodes.get(edge.a), this.nodes.get(edge.b)];
    if (!a) this.error("unknown_node", `${path}.a`, `Нет узла «${edge.a}»`);
    if (!b) this.error("unknown_node", `${path}.b`, `Нет узла «${edge.b}»`);
    if (!a || !b) return;

    const problem = edgeProblem(edge.kind, a, b);
    if (problem) return this.error("edge_kind", path, `Ребро «${edge.a}» — «${edge.b}»: ${problem}`);
    if (edge.kind === "walk") {
      this.link(a, b);
      const floor = this.floorOf(a);
      if (floor && crossesWall([a.at, b.at], this.wallsNear(floor, [a.at, b.at]), (point) => this.atDoor(floor, point))) {
        this.error("wall_crossing", path, `Ребро «${edge.a}» — «${edge.b}» проходит сквозь стену вне проёма`);
      }
    }
  }

  private link(a: IndoorNode, b: IndoorNode) {
    this.neighbours.set(a.id, [...(this.neighbours.get(a.id) ?? []), b]);
    this.neighbours.set(b.id, [...(this.neighbours.get(b.id) ?? []), a]);
  }

  private wallsNear(floor: FloorIndex, points: Point[]): Segment[] {
    const box = boxOf(points);
    return floor.walls.filter((wall) => boxesTouch(box, wall.box, 0.1)).map((wall) => wall.segment);
  }

  private atDoor(floor: FloorIndex, point: Point): boolean {
    return floor.doors.some((door) => distanceToSegment(point, door) <= DOOR_TOLERANCE);
  }

  /** Два ребра, сходящиеся в узле на глухой стене, — тот же проход сквозь неё. */
  private checkWallNode(node: IndoorNode, path: string) {
    const floor = this.floorOf(node);
    const neighbours = this.neighbours.get(node.id) ?? [];
    if (!floor || neighbours.length < 2 || this.atDoor(floor, node.at)) return;
    if (wallSeparates(node.at, this.wallsNear(floor, [node.at]), neighbours.map((n) => n.at))) {
      this.error("wall_crossing", path, `Узел «${node.id}» стоит на стене вне проёма и соединяет её стороны`);
    }
  }

  private warnUnreachable() {
    const passable = new Map<string, string[]>();
    for (const { a, b, closed } of this.graph.edges) {
      if (closed) continue;
      passable.set(a, [...(passable.get(a) ?? []), b]);
      passable.set(b, [...(passable.get(b) ?? []), a]);
    }
    const isStart = (node: IndoorNode) =>
      isOutdoor(node) || (node.space !== undefined && this.floorOf(node)?.spaces.get(node.space)?.type === "entrance");
    const queue = [...this.nodes.values()].filter(isStart).map((node) => node.id);
    const reached = new Set(queue);
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      for (const next of passable.get(id) ?? []) {
        if (reached.has(next)) continue;
        reached.add(next);
        queue.push(next);
      }
    }
    const spaces = new Set([...this.nodes.values()].filter((n) => reached.has(n.id)).map((n) => `${n.building}/${n.space}`));
    this.buildings.forEach((building, b) => building.floors.forEach((floor, f) => floor.spaces.forEach((space, s) => {
      if (space.number === undefined || spaces.has(`${building.code}/${space.key}`)) return;
      this.issues.push(importWarning(
        "unreachable_room", `buildings[${b}].floors[${f}].spaces[${s}]`, `К кабинету ${building.code} / ${space.number} нет пути от входа`
      ));
    })));
  }

  private staffSpaces(): StaffSpace[] {
    return this.buildings.flatMap(({ code, floors }) => floors.flatMap(({ level, spaces }) =>
      spaces.filter((space) => space.access === "staff").map((space) => ({ ...space, building: code, level }))));
  }
}

export type StaffSpace = Pick<IndoorSpace, "key" | "polygon" | "holes"> & { building: string; level: number };

/** Помечает узлы внутри служебных помещений и в их дверях. */
export function markStaffNodes(graph: IndoorGraph, spaces: readonly StaffSpace[]): IndoorGraph {
  const staffAt = (node: IndoorNode) => spaces.filter((space) => space.building === node.building && space.level === node.level);
  const inside = new Set(graph.nodes.filter((node) => staffAt(node).some((space) =>
    space.key === node.space || (insideSpace(node.at, space) && distanceToWalls(node.at, space) > DOOR_TOLERANCE)
  )).map((node) => node.id));

  const neighbours = new Map<string, string[]>();
  for (const { a, b, kind } of graph.edges) {
    if (kind !== "walk") continue;
    neighbours.set(a, [...(neighbours.get(a) ?? []), b]);
    neighbours.set(b, [...(neighbours.get(b) ?? []), a]);
  }
  // Дверь служебного помещения после вырезания становится тупиком, а её id выдавал бы номер кабинета
  const isStaffDoor = (node: IndoorNode) => {
    const around = neighbours.get(node.id) ?? [];
    return node.space === undefined && around.some((id) => inside.has(id)) && around.filter((id) => !inside.has(id)).length <= 1 &&
      staffAt(node).some((space) => distanceToWalls(node.at, space) <= STAFF_DOOR_TOLERANCE);
  };
  return { ...graph, nodes: graph.nodes.map((node) => (inside.has(node.id) || isStaffDoor(node) ? { ...node, staff: true } : node)) };
}

function edgeProblem(kind: string, a: IndoorNode, b: IndoorNode): string | undefined {
  if (a.id === b.id) return "начало и конец совпадают";
  if (kind === "walk") return !isOutdoor(a) && sameFloor(a, b) ? undefined : "walk соединяет узлы одного этажа";
  if (kind === "outdoor") return isOutdoor(a) || isOutdoor(b) ? undefined : "outdoor — это улица или вход с улицы";
  if (kind === "passage") return !isOutdoor(a) && !isOutdoor(b) && a.building !== b.building ? undefined : "passage соединяет разные корпуса";
  return !isOutdoor(a) && a.building === b.building && a.level !== b.level ? undefined : `${kind} соединяет разные этажи одного корпуса`;
}

/** Проверяет граф проходов и помечает узлы служебных помещений. */
export function checkIndoorGraph(buildings: readonly IndoorBuilding[], graph: IndoorGraph): { graph: IndoorGraph; issues: ImportIssue[] } {
  const check = new GraphCheck(buildings, graph);
  const checked = check.run();
  return { graph: checked, issues: check.issues };
}
