import fs from "fs";
import path from "path";
import { checkIndoorPackage } from "../../../src/domain/services/indoor/checkIndoorPackage";
import { indoorPackage, RawPackage, spaceOf } from "../../fixtures/indoorPackage";

const check = (change?: (pkg: RawPackage) => void) => {
  const pkg = indoorPackage();
  change?.(pkg);
  return checkIndoorPackage(pkg);
};
const errors = (change: (pkg: RawPackage) => void) =>
  check(change).issues.filter((i) => i.severity === "error").map((i) => `${i.code} ${i.path}`);
const node = (pkg: RawPackage, id: string) => pkg.graph.nodes.find((n) => n.id === `DEMO-9-${id}`)!;

describe("Проверка пакета планов", () => {
  it("корректный пакет проходит без замечаний", () => {
    const result = check();

    expect(result.issues).toEqual([]);
    expect(result.package!.buildings[0].floors[0].spaces[1]).toMatchObject({ key: "n-101", access: "all" });
  });

  it("демонстрационный пакет приложения проходит без ошибок", () => {
    const file = path.join(__dirname, "../../../src/infrastructure/database/demo/demoIndoor.json");

    const { issues } = checkIndoorPackage(JSON.parse(fs.readFileSync(file, "utf-8")));

    // И предупреждений нет: к каждому кабинету есть путь от входа
    expect(issues).toEqual([]);
  });

  describe("схема", () => {
    it.each<[string, unknown]>([["null", null], ["массив", []], ["строка", "x"], ["чужой формат", { ...indoorPackage(), format: "x/2" }]])(
      "%s — ошибка без исключения", (_name, raw) => {
        const result = checkIndoorPackage(raw);
        expect(result.package).toBeUndefined();
        expect(result.issues[0]).toMatchObject({ severity: "error", code: "schema" });
      });

    it("опечатка в поле не проглатывается: иначе служебное помещение стало бы открытым", () => {
      expect(errors((p) => { spaceOf(p, "n-102").acess = "staff"; })).toEqual(["schema buildings[0].floors[0].spaces[2]"]);
    });

    it.each([Infinity, NaN, 1e9, "5"])("координата %p отклоняется", (value) => {
      expect(errors((p) => { spaceOf(p, "n-101").polygon[0][0] = value as number; })[0]).toBe("schema buildings[0].floors[0].spaces[1].polygon[0][0]");
    });

    it("слишком много точек в контуре", () => {
      expect(errors((p) => { spaceOf(p, "n-101").polygon = Array.from({ length: 2000 }, (_, i) => [i, 0]); })[0]).toMatch(/^schema .*polygon$/);
    });

    it("отчёт ограничен по длине", () => {
      const { issues } = check((p) => { p.graph.edges = Array.from({ length: 1000 }, () => ({ a: "x", b: "y", kind: "walk" })); });
      expect(issues.length).toBeLessThanOrEqual(201);
      expect(issues[issues.length - 1].code).toBe("too_many_issues");
    });
  });

  describe("коды и ссылки", () => {
    it.each<[string, string, (p: RawPackage) => void]>([
      ["повтор корпуса", "duplicate_building buildings[1].code", (p) => { p.buildings.push(structuredClone(p.buildings[0])); }],
      ["повтор этажа", "duplicate_floor buildings[0].floors[2].level", (p) => { p.buildings[0].floors.push({ ...structuredClone(p.buildings[0].floors[0]), spaces: [] }); }],
      ["повтор ключа в корпусе", "duplicate_key buildings[0].floors[1].spaces[0].key", (p) => { spaceOf(p, "hall-2").key = "hall-1"; }],
      ["повтор номера в корпусе", "duplicate_number buildings[0].floors[1].spaces[1].number", (p) => { spaceOf(p, "n-201").number = "101"; }],
      ["повтор блока", "duplicate_block buildings[0].blocks[1].code", (p) => { (p.buildings[0].blocks as unknown[]).push((p.buildings[0].blocks as unknown[])[0]); }],
      ["нет блока", "unknown_block buildings[0].floors[0].spaces[1].block", (p) => { spaceOf(p, "n-101").block = "Z"; }],
      ["повтор узла", "duplicate_node graph.nodes[1].id", (p) => { p.graph.nodes[1].id = p.graph.nodes[0].id; }],
      ["нет узла", "unknown_node graph.edges[0].a", (p) => { p.graph.edges[0].a = "нет"; }],
      ["нет корпуса у узла", "unknown_floor graph.nodes[1]", (p) => { p.graph.nodes[1].building = "DEMO-8"; }],
      ["корпус без этажа у узла", "unknown_floor graph.nodes[1]", (p) => { delete p.graph.nodes[1].level; }],
      ["нет помещения у узла", "unknown_space graph.nodes[1].space", (p) => { p.graph.nodes[1].space = "n-999"; }],
      ["код корпуса демо-пакета", "building_code buildings[0].code", (p) => { p.buildings[0].code = "A"; }],
    ])("%s", (_name, expected, change) => {
      expect(errors(change)).toContain(expected);
    });

    it("у реального пакета код корпуса не начинается с DEMO-", () => {
      expect(errors((p) => { p.isDemo = false; })).toContain("building_code buildings[0].code");
    });

    it("одинаковый номер в разных корпусах — не ошибка", () => {
      const second = indoorPackage({ code: "DEMO-8" });
      expect(errors((p) => {
        p.buildings.push(second.buildings[0]);
        p.graph.nodes.push(...second.graph.nodes);
        p.graph.edges.push(...second.graph.edges);
      })).toEqual([]);
    });
  });

  describe("контуры", () => {
    const polygon = (key: string, points: number[][]) => (p: RawPackage) => {
      spaceOf(p, key).polygon = points;
      p.graph = { nodes: [], edges: [] };
    };

    it.each<[string, string, number[][]]>([
      ["нулевая площадь", "zero_area", [[1, 5], [2, 5], [3, 5]]],
      ["точки совпали", "zero_area", [[1, 5], [1, 5], [1, 5]]],
      ["самопересечение", "self_intersection", [[0, 4], [5, 10], [5, 4], [0, 10], [2, 12]]],
      ["вырожденный отросток", "self_intersection", [[0, 4], [5, 4], [5, 10], [5, 6], [0, 6]]],
      ["вершина за контуром", "outside_outline", [[1, 1], [9, 1], [30, 5]]],
    ])("%s", (_name, code, points) => {
      expect(errors(polygon("n-101", points))).toContain(`${code} buildings[0].floors[0].spaces[1].polygon`);
    });

    it("повтор первой точки в конце контура допустим и убирается", () => {
      const result = check((p) => { spaceOf(p, "n-101").polygon.push([0, 4]); });
      expect(result.issues).toEqual([]);
      expect(result.package!.buildings[0].floors[0].spaces[1].polygon).toHaveLength(4);
    });

    it("помещение может выступать за контур в пределах 0,3 м", () => {
      expect(errors(polygon("n-101", [[-0.25, 4], [5, 4], [5, 10], [-0.25, 10]]))).toEqual([]);
      expect(errors(polygon("n-101", [[-0.4, 4], [5, 4], [5, 10], [-0.4, 10]]))).toEqual(["outside_outline buildings[0].floors[0].spaces[1].polygon"]);
    });

    it("вогнутый контур: сторона помещения не срезает угол снаружи", () => {
      expect(errors((p) => {
        polygon("n-101", [[1, 1], [9, 1], [1, 9]])(p);
        const f = p.buildings[0].floors[0];
        f.outline = [[[0, 0], [10, 0], [10, 2], [2, 2], [2, 10], [0, 10]]];
        f.spaces = [spaceOf(p, "n-101")];
      })).toEqual(["outside_outline buildings[0].floors[0].spaces[0].polygon"]);
    });

    it("помещение внутри двора — ошибка", () => {
      expect(errors((p) => {
        polygon("n-101", [[1, 5], [3, 5], [3, 7], [1, 7]])(p);
        p.buildings[0].floors[0].holes = [[[0, 4], [5, 4], [5, 10], [0, 10]]];
      })).toContain("outside_outline buildings[0].floors[0].spaces[1].polygon");
    });
  });

  it("вырез помещения: его стены непроходимы, а узел внутри выреза — вне помещения", () => {
    const ring = (at: number[]) => (p: RawPackage) => {
      Object.assign(spaceOf(p, "hall-1"), { holes: [[[4, 1], [6, 1], [6, 3], [4, 3]]] });
      node(p, "1-hall").at = at;
    };
    expect(errors(ring([5, 0.5]))).toEqual(["wall_crossing graph.edges[2]", "wall_crossing graph.edges[4]"]);
    expect(errors(ring([5, 2]))).toContain("node_outside_space graph.nodes[1].at");
    expect(errors((p) => { spaceOf(p, "hall-1").holes = [[[4, 1], [6, 1], [6, 9], [4, 9]]]; }))
      .toContain("outside_outline buildings[0].floors[0].spaces[0].holes[0]");
  });

  describe("граф", () => {
    it("узел помещения вне помещения", () => {
      expect(errors((p) => { node(p, "1-01").at = [2.5, 2]; })).toContain("node_outside_space graph.nodes[2].at");
    });

    it("переход сквозь стену", () => {
      expect(errors((p) => { p.graph.edges.push({ a: "DEMO-9-1-01", b: "DEMO-9-1-02", kind: "walk" }); })).toEqual(["wall_crossing graph.edges[10]"]);
    });

    it("проход через проём чужого помещения этажа допустим, рядом с проёмом — в пределах 0,15 м", () => {
      const direct = (x: number) => (p: RawPackage) => {
        node(p, "1-hall").at = [x, 2];
        node(p, "1-01").at = [x, 7];
        p.graph.edges = [{ a: "DEMO-9-1-hall", b: "DEMO-9-1-01", kind: "walk" }];
      };
      expect(errors(direct(2.5))).toEqual([]);
      expect(errors(direct(3.1))).toEqual([]);
      expect(errors(direct(3.3))).toEqual(["wall_crossing graph.edges[0]"]);
    });

    it("ребро вдоль стены и касание угла — не пересечение", () => {
      expect(errors((p) => {
        p.graph.nodes.push(
          { id: "s1", building: "DEMO-9", level: 1, at: [1, 4] }, { id: "s2", building: "DEMO-9", level: 1, at: [9, 4] },
          { id: "c1", building: "DEMO-9", level: 1, at: [0.5, 4.5] }, { id: "c2", building: "DEMO-9", level: 1, at: [4.5, 9.5] },
        );
        p.graph.edges.push({ a: "s1", b: "s2", kind: "walk" }, { a: "c1", b: "c2", kind: "walk" });
      })).toEqual([]);
    });

    it("проход точно через общую вершину двух отрезков стены — пересечение", () => {
      expect(errors((p) => {
        spaceOf(p, "n-101").polygon = [[0, 4], [1, 4], [5, 4], [5, 10], [0, 10]];
        p.graph.nodes.push({ id: "v1", building: "DEMO-9", level: 1, at: [1, 2] }, { id: "v2", building: "DEMO-9", level: 1, at: [1, 6] });
        p.graph.edges.push({ a: "v1", b: "v2", kind: "walk" });
      })).toEqual(["wall_crossing graph.edges[10]"]);
    });

    it("переход между корпусами есть, только если он описан", () => {
      const second = indoorPackage({ code: "DEMO-8" });
      expect(errors((p) => {
        p.buildings.push(...second.buildings);
        p.graph.nodes.push(...second.graph.nodes);
        p.graph.edges.push(...second.graph.edges, { a: "DEMO-9-1-hall", b: "DEMO-8-1-hall", kind: "passage" });
      })).toEqual([]);
    });

    it("служебное место помечено и на улице", () => {
      const result = check((p) => { p.graph.nodes[0].place = { kind: "gate", name: { ru: "Служебная калитка", en: "Staff gate" }, access: "staff" }; });
      const node = result.package!.graph.nodes[0];
      expect(node).toMatchObject({ staff: true, place: { kind: "gate" } });
      expect(node.place).not.toHaveProperty("access");
    });

    it("место на карте не может быть помещением", () => {
      const place = { kind: "entrance", name: { ru: "Вход", en: "Entrance" } };
      expect(errors((p) => { p.graph.nodes[1].place = place; })).toEqual(["place_in_space graph.nodes[1].place"]);
    });

    it("узел на глухой стене не позволяет пройти сквозь неё двумя рёбрами", () => {
      expect(errors((p) => {
        p.graph.nodes.push({ id: "w", building: "DEMO-9", level: 1, at: [4.5, 4] });
        p.graph.edges.push({ a: "DEMO-9-1-hall", b: "w", kind: "walk" }, { a: "w", b: "DEMO-9-1-01", kind: "walk" });
      })).toEqual(["wall_crossing graph.nodes[11]"]);
    });

    it.each<[string, string, string, string]>([
      ["walk между этажами", "walk", "DEMO-9-1-hall", "DEMO-9-2-hall"],
      ["walk на улицу", "walk", "DEMO-9-1-hall", "DEMO-9-street"],
      ["лестница на одном этаже", "stairs", "DEMO-9-1-hall", "DEMO-9-1-01-door"],
      ["лифт на улицу", "lift", "DEMO-9-street", "DEMO-9-1-hall"],
      ["outdoor внутри", "outdoor", "DEMO-9-1-hall", "DEMO-9-1-01-door"],
      ["переход внутри корпуса", "passage", "DEMO-9-1-hall", "DEMO-9-2-hall"],
      ["переход на улицу", "passage", "DEMO-9-1-hall", "DEMO-9-street"],
      ["петля", "walk", "DEMO-9-1-hall", "DEMO-9-1-hall"],
    ])("%s", (_name, kind, a, b) => {
      expect(errors((p) => { p.graph.edges.push({ a, b, kind }); })).toEqual(["edge_kind graph.edges[10]"]);
    });

    it("кабинет без пути — предупреждение; закрытый проход путём не считается", () => {
      const result = check((p) => { p.graph.edges.find((e) => e.kind === "stairs")!.closed = true; });

      expect(result.issues.map((i) => `${i.severity} ${i.code} ${i.path}`)).toEqual([
        "warning unreachable_room buildings[0].floors[1].spaces[1]",
        "warning unreachable_room buildings[0].floors[1].spaces[2]",
      ]);
      expect(result.package).toBeDefined();
    });

    it("узлы служебных помещений помечаются, даже если помещение не указано; их дверь — тоже", () => {
      const result = check((p) => { delete node(p, "1-02").space; });

      const staff = result.package!.graph.nodes.filter((n) => n.staff).map((n) => n.id);
      expect(staff).toEqual(["DEMO-9-1-02", "DEMO-9-1-02-door", "DEMO-9-2-02", "DEMO-9-2-02-door"]);
    });
  });

  describe("привязка и контрольная сумма", () => {
    it("placement: поворот, масштаб и сдвиг применяются к контурам, проёмам и узлам корпуса, но не к улице", () => {
      const result = check((p) => { p.buildings[0].placement = { origin: [100, 50], angle: 90, scale: 2 }; });

      expect(result.issues).toEqual([]);
      const pkg = result.package!;
      expect(pkg.buildings[0].floors[0].spaces[1].polygon).toEqual([[92, 50], [92, 60], [80, 60], [80, 50]]);
      expect(pkg.buildings[0].floors[0].spaces[1].doors).toEqual([[92, 54, 92, 56]]);
      expect(pkg.graph.nodes.slice(0, 2).map((n) => n.at)).toEqual([[5, -5], [96, 60]]);
      expect(pkg.buildings[0]).not.toHaveProperty("placement");
    });

    it("сумма не зависит от порядка полей и меняется с содержимым", () => {
      const reversed = Object.fromEntries(Object.entries(indoorPackage()).reverse());

      expect(checkIndoorPackage(reversed).checksum).toBe(check().checksum);
      expect(check((p) => { p.title = "Другой"; }).checksum).not.toBe(check().checksum);
      expect(check().checksum).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  it("большой этаж проверяется быстро", () => {
    const started = performance.now();
    const { issues } = check((p) => {
      const f = p.buildings[0].floors[0];
      f.outline = [[[0, 0], [600, 0], [600, 600], [0, 600]]];
      f.spaces = Array.from({ length: 900 }, (_, i) => {
        const [x, y] = [(i % 30) * 20, Math.floor(i / 30) * 20];
        return { key: `s${i}`, type: "common", polygon: [[x, y], [x + 18, y], [x + 18, y + 18], [x, y + 18]] };
      });
      p.graph.nodes = f.spaces.flatMap((s, i) => [0, 1, 2].map((n) => ({ id: `${i}-${n}`, building: "DEMO-9", level: 1, space: s.key, at: [s.polygon[0][0] + 2 + n, s.polygon[0][1] + 2] })));
      p.graph.edges = f.spaces.flatMap((_, i) => [0, 1].map((n) => ({ a: `${i}-${n}`, b: `${i}-${n + 1}`, kind: "walk" })));
    });
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
