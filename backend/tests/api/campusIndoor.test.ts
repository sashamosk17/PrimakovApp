import express from "express";
import request from "supertest";
import { ImportIndoorPackageUseCase } from "../../src/application/campus/ImportIndoorPackageUseCase";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockIndoorMapRepository } from "../../src/infrastructure/database/memory/MockIndoorMapRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { campusRoutes } from "../../src/presentation/routes/campusRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { approvedPackage, indoorPackage, RawPackage, spaceOf } from "../fixtures/indoorPackage";

// Планы этажей: доступ, служебные помещения, демо-режим и управление версиями (docs/campus_indoor.md).

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `u-${role}`, email: "u@primakov.school", role, permissions: [] })}`,
});
const UNKNOWN_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

async function createApp(packages: RawPackage[] = [], demoMode = true) {
  const maps = new MockIndoorMapRepository();
  for (const raw of packages) {
    const loaded = await new ImportIndoorPackageUseCase(maps).execute(raw, { publish: true, dryRun: false, demoMode: true });
    expect(loaded.value.ok).toBe(true);
  }
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/campus", campusRoutes(maps, { demoMode }));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(), requestRepository: new MockRequestRepository(), ratingRepository: new MockRatingRepository(),
    auditRepository: audit, indoorMapRepository: maps, demoMode,
  }));
  app.use(errorHandlerMiddleware);
  const get = (path: string, role: Role = "STUDENT") => request(app).get(path).set(auth(role));
  const post = (path: string, body?: object, role: Role = "ADMIN") => request(app).post(path).set(auth(role)).send(body);
  return { app, maps, audit, get, post };
}

const FLOOR = "/api/campus/indoor/buildings/B/floors/1";

describe("GET /api/campus/indoor*", () => {
  it.each(["/api/campus/indoor", "/api/campus/indoor/graph", FLOOR])("401 без токена: %s", async (path) => {
    const { app } = await createApp([approvedPackage()]);
    expect((await request(app).get(path)).status).toBe(401);
  });

  it("без планов — пустые списки", async () => {
    const { get } = await createApp();
    expect((await get("/api/campus/indoor")).body).toEqual({ status: "success", data: { buildings: [], spaces: [], places: [] } });
    expect((await get("/api/campus/indoor/graph")).body.data).toEqual({ nodes: [], edges: [] });
  });

  it("индекс: корпуса с этажами и помещения без геометрии", async () => {
    const { get } = await createApp([approvedPackage()]);

    const { status, body } = await get("/api/campus/indoor", "TEACHER");

    expect(status).toBe(200);
    expect(body.data.buildings).toEqual([{
      code: "B", objectId: "school-1", name: { ru: "Корпус", en: "Building" }, isDemo: false, versionId: expect.any(String),
      blocks: [{ code: "N", name: { ru: "Северный", en: "North" }, color: "yellow" }],
      floors: [{ level: 1, name: { ru: "1", en: "1" } }, { level: 2, name: { ru: "2", en: "2" } }],
    }]);
    expect(body.data.spaces[1]).toEqual({
      building: "B", level: 1, key: "n-101", type: "classroom", number: "101", name: { ru: "Кабинет 101", en: "Room 101" },
      block: "N", keywords: ["математика"], capacity: 24, roomId: expect.any(String),
    });
  });

  it("индекс: входы с именами; служебный вход и вход демо-пакета лишним не показываются", async () => {
    const raw = approvedPackage();
    raw.graph.nodes.push(
      { id: "gate", at: [-5, -5], place: { kind: "main_entrance", name: { ru: "Главный вход", en: "Main entrance" } } },
      { id: "staff-door", at: [7, 7], building: "B", level: 1, place: { kind: "entrance", name: { ru: "Служебный вход", en: "Staff door" } } },
    );
    const { get } = await createApp([raw]);
    const places = async (role: Role) => (await get("/api/campus/indoor", role)).body.data.places;

    expect(await places("STUDENT")).toEqual([
      { id: "gate", at: [-5, -5], kind: "main_entrance", name: { ru: "Главный вход", en: "Main entrance" }, isDemo: false },
    ]);
    expect((await places("TEACHER")).map((p: { id: string; building?: string }) => [p.id, p.building])).toEqual([["gate", undefined], ["staff-door", "B"]]);

    const demo = indoorPackage();
    demo.graph.nodes.push({ id: "demo-gate", at: [-5, -5], place: { kind: "gate", name: { ru: "Калитка", en: "Gate" } } });
    const hidden = await createApp([demo], false);
    expect((await hidden.get("/api/campus/indoor", "ADMIN")).body.data.places).toEqual([]);
  });

  it("этаж: геометрия и проёмы", async () => {
    const { get } = await createApp([approvedPackage()]);
    const { data } = (await get(FLOOR, "TEACHER")).body;
    expect(Object.keys(data).sort()).toEqual(["building", "holes", "level", "outline", "spaces", "versionId"]);
    expect(data.spaces.map((s: { key: string }) => s.key)).toEqual(["hall-1", "n-101", "n-102"]);
    expect(data.spaces[1].doors).toEqual([[2, 4, 3, 4]]);
  });

  it.each(["/api/campus/indoor/buildings/B/floors/9", "/api/campus/indoor/buildings/Z/floors/1"])("404: %s", async (path) => {
    const { get } = await createApp([approvedPackage()]);
    expect((await get(path)).status).toBe(404);
  });

  it.each(["B/floors/1a", "B/floors/99999999999", "B/floors/1.5", `${"B".repeat(21)}/floors/1`, "%3Cb%3E/floors/1"])("400: %s", async (path) => {
    const { get } = await createApp([approvedPackage()]);
    const res = await get(`/api/campus/indoor/buildings/${path}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("сбой хранилища — 500 без текста ошибки", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { maps, get } = await createApp();
    jest.spyOn(maps, "getPublishedMaps").mockResolvedValue(Result.fail("secret"));
    const res = await get("/api/campus/indoor");
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
    jest.restoreAllMocks();
  });

  describe("служебные помещения", () => {
    const all = async (role: Role) => {
      const raw = approvedPackage();
      delete raw.graph.nodes.find((n) => n.id === "B-1-02")!.space;
      const { get } = await createApp([raw]);
      const responses = await Promise.all(["/api/campus/indoor", "/api/campus/indoor/graph", FLOOR].map((path) => get(path, role)));
      return responses.map((r) => r.body.data);
    };

    it("ученику не раскрываются ни в индексе, ни в графе, ни в плане", async () => {
      const [index, graph, floor] = await all("STUDENT");

      expect(JSON.stringify([index, graph, floor])).not.toMatch(/n-102|n-202|Служебная|Staff|"102"|1-02/);
      expect(index.spaces.map((s: { key: string }) => s.key)).toEqual(["hall-1", "n-101", "hall-2", "n-201"]);
      expect(floor.spaces[2]).toEqual({ key: "restricted:1", type: "service", polygon: [[5, 4], [10, 4], [10, 10], [5, 10]], doors: [] });
      const ids = new Set(graph.nodes.map((n: { id: string }) => n.id));
      expect(graph.edges.every((e: { a: string; b: string }) => ids.has(e.a) && ids.has(e.b))).toBe(true);
      expect(graph.edges).toHaveLength(6);
    });

    it.each<Role>(["TEACHER", "STAFF", "ADMIN", "SUPERADMIN"])("%s видит всё", async (role) => {
      const [index, graph, floor] = await all(role);
      expect(index.spaces).toHaveLength(6);
      expect(graph.nodes).toHaveLength(11);
      expect(floor.spaces[2]).toMatchObject({ key: "n-102", number: "102", access: "staff" });
    });

    it("внутренние признаки и сведения об источнике клиенту не уходят", async () => {
      expect(JSON.stringify(await all("ADMIN"))).not.toMatch(/"staff":|checksum|approval|Приказ|tests\/fixtures/);
    });

    it("вырез служебного помещения остаётся в контуре", async () => {
      const raw = approvedPackage();
      const holes = [[[6, 5], [7, 5], [7, 6], [6, 6]]];
      spaceOf(raw, "n-102").holes = holes;
      const { get } = await createApp([raw]);
      expect((await get(FLOOR)).body.data.spaces[2]).toMatchObject({ type: "service", holes });
    });
  });

  describe("демо-данные", () => {
    it("без DEMO_MODE не отдаются никому, реальный план остаётся", async () => {
      const { get } = await createApp([indoorPackage(), approvedPackage()], false);
      for (const role of ["STUDENT", "SUPERADMIN"] as const) {
        expect((await get("/api/campus/indoor", role)).body.data.buildings.map((b: { code: string }) => b.code)).toEqual(["B"]);
        expect(JSON.stringify((await get("/api/campus/indoor/graph", role)).body)).not.toContain("DEMO");
        expect((await get("/api/campus/indoor/buildings/DEMO-9/floors/1", role)).status).toBe(404);
      }
    });

    it("при DEMO_MODE отдаются с пометкой; одинаковые номера в разных корпусах не смешиваются", async () => {
      const { get } = await createApp([indoorPackage(), approvedPackage()]);
      const { data } = (await get("/api/campus/indoor")).body;
      expect(data.buildings.map((b: { code: string; isDemo: boolean }) => [b.code, b.isDemo])).toEqual([["B", false], ["DEMO-9", true]]);
      const rooms = data.spaces.filter((s: { number?: string }) => s.number === "101");
      expect(rooms.map((s: { building: string }) => s.building)).toEqual(["B", "DEMO-9"]);
      expect(rooms[0].roomId).not.toBe(rooms[1].roomId);
    });
  });
});

describe("/api/admin/campus", () => {
  const routes: ["get" | "post", string][] = [
    ["get", "/api/admin/campus/versions"], ["post", "/api/admin/campus/import"],
    ["post", `/api/admin/campus/versions/${UNKNOWN_ID}/publish`], ["post", `/api/admin/campus/versions/${UNKNOWN_ID}/rollback`],
  ];

  it.each(routes)("%s %s: 401 без токена, 403 не администратору", async (method, path) => {
    const { app } = await createApp();
    expect((await request(app)[method](path)).status).toBe(401);
    for (const role of ["STUDENT", "TEACHER", "STAFF"] as const) expect((await request(app)[method](path).set(auth(role))).status).toBe(403);
  });

  it("импорт черновика, публикация и откат", async () => {
    const { get, post, audit } = await createApp();

    const imported = await post("/api/admin/campus/import", approvedPackage());
    expect(imported.status).toBe(201);
    expect(imported.body.data).toMatchObject({ ok: true, created: true, status: "draft" });
    expect((await get("/api/campus/indoor")).body.data.buildings).toEqual([]);
    const id = imported.body.data.versionId;

    expect((await post("/api/admin/campus/import", approvedPackage())).status).toBe(200);
    expect((await post(`/api/admin/campus/versions/${id}/publish`)).body.data).toMatchObject({ status: "published" });
    expect((await get("/api/campus/indoor")).body.data.buildings).toHaveLength(1);
    expect((await get("/api/admin/campus/versions", "ADMIN")).body.data).toEqual([expect.objectContaining({ id, status: "published", buildings: ["B"] })]);

    expect((await post(`/api/admin/campus/versions/${id}/rollback`)).status).toBe(200);
    expect((await post(`/api/admin/campus/versions/${id}/rollback`)).status).toBe(409);

    await new Promise((resolve) => setImmediate(resolve));
    const logs = (await audit.getRecent()).value;
    expect(logs.map((log) => log.action).sort()).toEqual([
      "CREATE_CAMPUS_MAP", "CREATE_CAMPUS_MAP", "CREATE_CAMPUS_MAP", "CREATE_CAMPUS_MAP", "FAILED_CREATE_CAMPUS_MAP",
    ]);
    expect(logs.every((log) => log.entity === "CAMPUS_MAP" && log.entityId === id)).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(/polygon|Приказ|n-101/);
  });

  it("откат, открывающий служебный кабинет: 409, с allowReopen=true — 200", async () => {
    const closing = approvedPackage();
    spaceOf(closing, "n-101").access = "staff";
    const { post, get } = await createApp([approvedPackage(), closing]);
    const { id } = (await get("/api/admin/campus/versions", "ADMIN")).body.data.find((v: { status: string }) => v.status === "published");
    const rollback = `/api/admin/campus/versions/${id}/rollback`;

    for (const path of [rollback, `${rollback}?allowReopen=false`]) {
      const refused = await post(path);
      expect(refused.status).toBe(409);
      expect(refused.body.error).toMatchObject({ code: "MAP_REJECTED", details: [expect.objectContaining({ code: "room_access_reopened" })] });
    }
    expect((await post(`${rollback}?allowReopen=1`)).status).toBe(400);

    const confirmed = await post(`${rollback}?allowReopen=true`);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.issues).toEqual([expect.objectContaining({ severity: "warning", code: "room_access_reopened" })]);
  });

  it("dry-run отдаёт отчёт и ничего не сохраняет", async () => {
    const { get, post } = await createApp();
    const ok = await post("/api/admin/campus/import?dryRun=true", approvedPackage());
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ ok: true, dryRun: true, versionId: null });

    const wrong = await post("/api/admin/campus/import?dryRun=true", { format: "x" });
    expect(wrong.status).toBe(200);
    expect(wrong.body.data).toMatchObject({ ok: false, issues: expect.arrayContaining([expect.objectContaining({ code: "schema", path: "format" })]) });
    expect((await get("/api/admin/campus/versions", "ADMIN")).body.data).toEqual([]);
  });

  it("неверный пакет — 400 с кодами и путями, неверный dryRun — 400", async () => {
    const { post } = await createApp();
    const res = await post("/api/admin/campus/import", { format: "x" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: "MAP_REJECTED", details: expect.arrayContaining([expect.objectContaining({ path: "format" })]) });
    expect((await post("/api/admin/campus/import?dryRun=1", approvedPackage())).status).toBe(400);
  });

  it("публикация без утверждения — 409, неизвестная версия — 404, неверный id — 400", async () => {
    const { post } = await createApp();
    const draft = await post("/api/admin/campus/import", { ...approvedPackage(), approval: null });
    const rejected = await post(`/api/admin/campus/versions/${draft.body.data.versionId}/publish`);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.details[0].code).toBe("approval_missing");
    expect((await post(`/api/admin/campus/versions/${UNKNOWN_ID}/publish`)).status).toBe(404);
    expect((await post(`/api/admin/campus/versions/${UNKNOWN_ID}/rollback`)).status).toBe(404);
    expect((await post("/api/admin/campus/versions/abc/publish")).status).toBe(400);
  });
});
