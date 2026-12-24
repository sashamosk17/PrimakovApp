/** Проверенный пакет планов: координаты территории в метрах, X на восток, Y на юг. Формат — docs/campus_indoor.md. */
export type Point = [number, number];
/** Проём в стене: x1, y1, x2, y2. */
export type Door = [number, number, number, number];

export const SPACE_TYPES = [
  "classroom", "lab", "hall", "library", "canteen", "sport", "office", "medical",
  "wc", "common", "corridor", "stairs", "lift", "entrance", "service",
] as const;
export type SpaceType = (typeof SPACE_TYPES)[number];

export type SpaceAccess = "all" | "staff";
/** `passage` — подтверждённый переход между корпусами: соседство контуров прохода не означает. */
export const EDGE_KINDS = ["walk", "stairs", "lift", "outdoor", "passage"] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

export const PLACE_KINDS = ["main_entrance", "entrance", "gate"] as const;
/** Именованная точка вне помещений: вход или калитка. С неё начинают и ею заканчивают маршрут. */
export interface NodePlace {
  kind: (typeof PLACE_KINDS)[number];
  name: LocalizedName;
}

export interface LocalizedName {
  ru: string;
  en: string;
}

export interface IndoorSpace {
  key: string;
  type: SpaceType;
  polygon: Point[];
  /** Вырезы: двор внутри кольцевого коридора. */
  holes?: Point[][];
  number?: string;
  name?: LocalizedName;
  block?: string;
  keywords?: string[];
  capacity?: number;
  doors: Door[];
  access: SpaceAccess;
  closed?: boolean;
}

export interface IndoorFloor {
  level: number;
  name: LocalizedName;
  outline: Point[][];
  holes: Point[][];
  spaces: IndoorSpace[];
}

export interface IndoorBlock {
  code: string;
  name: LocalizedName;
  color: string;
}

export interface IndoorBuilding {
  code: string;
  objectId: string;
  name: LocalizedName;
  blocks: IndoorBlock[];
  floors: IndoorFloor[];
}

export interface IndoorNode {
  id: string;
  at: Point;
  building?: string;
  level?: number;
  space?: string;
  place?: NodePlace;
  /** Внутри служебного помещения или в его двери: ученику узел не отдаётся. Клиенту признак не уходит. */
  staff?: true;
}

export interface IndoorEdge {
  a: string;
  b: string;
  kind: EdgeKind;
  closed?: boolean;
}

export interface IndoorGraph {
  nodes: IndoorNode[];
  edges: IndoorEdge[];
}

export interface IndoorApproval {
  by: string;
  date: string;
  document: string;
}

export interface IndoorPackage {
  package: string;
  title: string;
  isDemo: boolean;
  source: string;
  approval: IndoorApproval | null;
  buildings: IndoorBuilding[];
  graph: IndoorGraph;
}

/** Строка отчёта импорта: ошибка отменяет импорт, предупреждение — нет. `path` — место в файле. */
export interface ImportIssue {
  severity: "error" | "warning";
  code: string;
  path: string;
  message: string;
}

export const importError = (code: string, path: string, message: string): ImportIssue => ({ severity: "error", code, path, message });
export const importWarning = (code: string, path: string, message: string): ImportIssue => ({ severity: "warning", code, path, message });
export const hasErrors = (issues: readonly ImportIssue[]): boolean => issues.some((issue) => issue.severity === "error");
