import { Result } from "../../shared/Result";
import {
  Door, ImportIssue, IndoorApproval, IndoorBlock, IndoorGraph, IndoorNode, IndoorPackage, LocalizedName, NodePlace, Point, SpaceAccess, SpaceType,
} from "../entities/IndoorMap";
import { IncomingRoom, RoomCounts } from "../services/indoor/mergeRooms";

export const MAP_VERSION_NOT_FOUND = "Версия планов не найдена";
export const MAP_VERSION_NOT_PUBLISHED = "Откатить можно только опубликованную версию";
export const MAP_VERSION_NO_SNAPSHOT = "У версии нет данных для отката";

export type MapVersionStatus = "draft" | "published" | "archived";

/** Проверенное содержимое: план этажей или список кабинетов. */
export type MapDraft =
  | { kind: "plan"; package: IndoorPackage; checksum: string }
  | { kind: "rooms"; title: string; source: string; rooms: IncomingRoom[]; checksum: string };

export interface MapPublishOptions {
  /** Демо-данные публикуются только в DEMO_MODE. */
  demoMode: boolean;
}

export interface MapImportOptions extends MapPublishOptions {
  publish: boolean;
  /** Все проверки, включая БД, без единой записи. */
  dryRun: boolean;
}

export interface MapRollbackOptions {
  /** Подтверждение: после отката служебный кабинет станет открытым всем. */
  allowReopen?: boolean;
}

export interface MapReport {
  /** false — есть ошибки, в БД ничего не изменилось. */
  ok: boolean;
  dryRun: boolean;
  package: string;
  title: string;
  /** null — версия не сохранена. */
  versionId: string | null;
  status: MapVersionStatus | null;
  /** false — новая версия не создана: ошибка, dry-run или такое содержимое уже загружено. */
  created: boolean;
  content: { buildings: number; floors: number; spaces: number; rooms: number };
  /** Изменения справочника кабинетов; у черновика — какими они будут при публикации. */
  rooms: RoomCounts;
  issues: ImportIssue[];
  /** Только при откате: снова опубликованная версия. */
  restoredVersionId?: string | null;
}

export interface MapVersionSummary {
  id: string;
  package: string;
  kind: "plan" | "rooms";
  title: string;
  isDemo: boolean;
  status: MapVersionStatus;
  approval: IndoorApproval | null;
  buildings: string[];
  createdAt: Date;
  publishedAt: Date | null;
}

export interface PublishedBuilding {
  code: string;
  objectId: string;
  name: LocalizedName;
  blocks: IndoorBlock[];
  floors: { level: number; name: LocalizedName }[];
}

/** Помещение без геометрии. */
export interface PublishedSpace {
  building: string;
  level: number;
  key: string;
  type: SpaceType;
  number?: string;
  name?: LocalizedName;
  block?: string;
  keywords?: string[];
  capacity?: number;
  closed?: boolean;
  access: SpaceAccess;
  roomId?: string;
}

/** Узел графа, у которого есть имя: вход, калитка. */
export type PlaceNode = IndoorNode & { place: NodePlace };

export interface PublishedMap {
  versionId: string;
  isDemo: boolean;
  buildings: PublishedBuilding[];
  spaces: PublishedSpace[];
  places: PlaceNode[];
}

export interface PublishedGraph {
  isDemo: boolean;
  graph: IndoorGraph;
}

export interface PublishedFloorSpace extends Omit<PublishedSpace, "building" | "level" | "roomId"> {
  polygon: Point[];
  holes?: Point[][];
  doors: Door[];
}

export interface PublishedFloor {
  versionId: string;
  isDemo: boolean;
  building: string;
  level: number;
  outline: Point[][];
  holes: Point[][];
  spaces: PublishedFloorSpace[];
}

/** Чтение отдаёт и служебные, и демонстрационные данные: видимость по роли и DEMO_MODE решают use cases. */
export interface IIndoorMapRepository {
  /** Повтор того же содержимого новую версию не создаёт. */
  importVersion(draft: MapDraft, options: MapImportOptions): Promise<Result<MapReport>>;
  publish(id: string, options: MapPublishOptions): Promise<Result<MapReport>>;
  rollback(id: string, options?: MapRollbackOptions): Promise<Result<MapReport>>;
  listVersions(): Promise<Result<MapVersionSummary[]>>;
  getPublishedMaps(): Promise<Result<PublishedMap[]>>;
  getPublishedGraphs(): Promise<Result<PublishedGraph[]>>;
  getPublishedFloor(building: string, level: number): Promise<Result<PublishedFloor | null>>;
}
