import { randomUUID } from "crypto";
import {
  IIndoorMapRepository, MAP_VERSION_NOT_FOUND, MAP_VERSION_NOT_PUBLISHED, MapDraft, MapImportOptions, MapPublishOptions,
  MapReport, MapRollbackOptions, MapVersionSummary, PlaceNode, PublishedFloor, PublishedGraph, PublishedMap,
} from "../../../domain/repositories/IIndoorMapRepository";
import { hasErrors, importError, importWarning, ImportIssue, IndoorPackage } from "../../../domain/entities/IndoorMap";
import { reopened } from "../../../domain/services/indoor/mergeRooms";
import { Result } from "../../../shared/Result";

interface StoredVersion {
  summary: MapVersionSummary;
  checksum: string;
  package: IndoorPackage;
  previousId: string | null;
}

/** Версии планов в памяти, без справочника кабинетов: roomId — `корпус/номер`. Списки кабинетов не поддерживает. */
export class MockIndoorMapRepository implements IIndoorMapRepository {
  private readonly versions: StoredVersion[] = [];

  async importVersion(draft: MapDraft, options: MapImportOptions): Promise<Result<MapReport>> {
    if (draft.kind === "rooms") return Result.fail("Mock does not import room lists");
    const pkg = draft.package;
    let version = this.versions.find((v) => v.package.package === pkg.package && v.checksum === draft.checksum);
    const created = !version;
    const issues = publicationIssues(pkg, options.publish, options.demoMode);
    if (options.dryRun || hasErrors(issues)) return Result.ok(report(pkg, version, issues, { dryRun: options.dryRun }));
    if (!version) {
      version = {
        checksum: draft.checksum, package: pkg, previousId: null,
        summary: {
          id: randomUUID(), package: pkg.package, kind: "plan", title: pkg.title, isDemo: pkg.isDemo, status: "draft",
          approval: pkg.approval, buildings: pkg.buildings.map((b) => b.code), createdAt: new Date(), publishedAt: null,
        },
      };
      this.versions.push(version);
    }
    if (options.publish) this.setPublished(version);
    return Result.ok(report(pkg, version, issues, { created }));
  }

  async publish(id: string, options: MapPublishOptions): Promise<Result<MapReport>> {
    const version = this.versions.find((v) => v.summary.id === id);
    if (!version) return Result.fail(MAP_VERSION_NOT_FOUND);
    const issues = publicationIssues(version.package, true, options.demoMode);
    if (!hasErrors(issues)) this.setPublished(version);
    return Result.ok(report(version.package, version, issues));
  }

  async rollback(id: string, options: MapRollbackOptions = {}): Promise<Result<MapReport>> {
    const version = this.versions.find((v) => v.summary.id === id);
    if (!version) return Result.fail(MAP_VERSION_NOT_FOUND);
    if (version.summary.status !== "published") return Result.fail(MAP_VERSION_NOT_PUBLISHED);
    const previous = this.versions.find((v) => v.summary.id === version.previousId);
    const issues = previous ? reopenedRooms(version.package, previous.package, options.allowReopen ?? false) : [];
    if (hasErrors(issues)) return Result.ok(report(version.package, version, issues));
    version.summary.status = "archived";
    if (previous) previous.summary.status = "published";
    return Result.ok({ ...report(version.package, version, issues), restoredVersionId: previous?.summary.id ?? null });
  }

  async listVersions(): Promise<Result<MapVersionSummary[]>> {
    return Result.ok(this.versions.map((v) => ({ ...v.summary })));
  }

  async getPublishedMaps(): Promise<Result<PublishedMap[]>> {
    return Result.ok(this.published().map(({ summary, package: pkg }) => ({
      versionId: summary.id,
      isDemo: pkg.isDemo,
      buildings: pkg.buildings.map((b) => ({ ...b, floors: b.floors.map(({ level, name }) => ({ level, name })) })),
      spaces: pkg.buildings.flatMap((b) => b.floors.flatMap((f) => f.spaces.map(({ polygon: _p, holes: _h, doors: _d, ...space }) => ({
        building: b.code, level: f.level, ...space, ...(space.number !== undefined && { roomId: `${b.code}/${space.number}` }),
      })))),
      places: pkg.graph.nodes.filter((node): node is PlaceNode => node.place !== undefined),
    })));
  }

  async getPublishedGraphs(): Promise<Result<PublishedGraph[]>> {
    return Result.ok(this.published().map(({ package: pkg }) => ({ isDemo: pkg.isDemo, graph: pkg.graph })));
  }

  async getPublishedFloor(building: string, level: number): Promise<Result<PublishedFloor | null>> {
    for (const { summary, package: pkg } of this.published()) {
      const floor = pkg.buildings.find((b) => b.code === building)?.floors.find((f) => f.level === level);
      if (floor) {
        const { outline, holes, spaces } = floor;
        return Result.ok({ versionId: summary.id, isDemo: pkg.isDemo, building, level, outline, holes, spaces });
      }
    }
    return Result.ok(null);
  }

  private published(): StoredVersion[] {
    return this.versions.filter((v) => v.summary.status === "published").sort((a, b) => (a.summary.package < b.summary.package ? -1 : 1));
  }

  private setPublished(version: StoredVersion): void {
    const previous = this.published().find((v) => v !== version && v.summary.package === version.summary.package);
    if (previous) previous.summary.status = "archived";
    version.previousId = previous?.summary.id ?? null;
    version.summary.status = "published";
    version.summary.publishedAt = new Date();
  }
}

/** Кабинеты, служебные сейчас и открытые в версии, к которой вернёт откат. */
function reopenedRooms(current: IndoorPackage, previous: IndoorPackage, allowReopen: boolean): ImportIssue[] {
  const rooms = (pkg: IndoorPackage) => pkg.buildings.flatMap((b) => b.floors.flatMap((f) => f.spaces
    .filter((s) => s.number !== undefined).map((s) => ({ name: `${b.code} / ${s.number}`, staff: s.access === "staff" }))));
  const closed = new Set(rooms(current).filter((room) => room.staff).map((room) => room.name));
  return rooms(previous).filter((room) => !room.staff && closed.has(room.name)).map((room) => reopened(allowReopen, room.name));
}

function publicationIssues(pkg: IndoorPackage, publish: boolean, demoMode: boolean): ImportIssue[] {
  const blocker = publish ? importError : importWarning;
  if (pkg.isDemo) return demoMode ? [] : [blocker("demo_mode", "isDemo", "Демо-данные публикуются только при DEMO_MODE=true")];
  return pkg.approval ? [] : [blocker("approval_missing", "approval", "Нет утверждения")];
}

function report(pkg: IndoorPackage, version: StoredVersion | undefined, issues: ImportIssue[], extra: Partial<MapReport> = {}): MapReport {
  const floors = pkg.buildings.flatMap((b) => b.floors);
  const spaces = floors.flatMap((f) => f.spaces);
  return {
    ok: !hasErrors(issues), dryRun: false, package: pkg.package, title: pkg.title,
    versionId: version?.summary.id ?? null, status: version?.summary.status ?? null, created: false,
    content: { buildings: pkg.buildings.length, floors: floors.length, spaces: spaces.length, rooms: spaces.filter((s) => s.number !== undefined).length },
    rooms: { created: 0, updated: 0, deactivated: 0, unlinked: 0 }, issues, ...extra,
  };
}
