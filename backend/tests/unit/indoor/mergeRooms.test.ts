import { IncomingRoom, mergeRooms, RoomRow, RoomValues, revertRooms } from "../../../src/domain/services/indoor/mergeRooms";

const VERSION = "v2";
const values = (fields: Partial<RoomValues> = {}): RoomValues => ({
  name: null, nameEn: null, block: null, type: null, capacity: null, floor: 1, access: "all", isActive: true,
  mapKey: null, mapVersionId: null, verification: "unverified", source: "manual", isDemo: false, ...fields,
});
const row = (fields: Partial<RoomRow> = {}): RoomRow => ({ id: "r1", building: "B", number: "101", ...values(), ...fields });
const incoming = (fields: Partial<IncomingRoom> = {}): IncomingRoom =>
  ({ path: "p", building: "B", number: "101", floor: 1, name: "Физика", mapKey: "n-101", access: "all", verified: true, isDemo: false, ...fields });

const merge = (rooms: IncomingRoom[], existing: RoomRow[] = [], last: [string, RoomValues][] = [], linked: RoomRow[] = []) =>
  mergeRooms({ versionId: VERSION, source: "plan", incoming: rooms, existing, lastWritten: new Map(last), previouslyLinked: linked, newId: () => "new" });
const codes = (result: { issues: { severity: string; code: string }[] }) => result.issues.map((i) => `${i.severity} ${i.code}`);

describe("Слияние кабинетов при публикации", () => {
  it("новый кабинет создаётся с привязкой к плану", () => {
    const { changes, issues } = merge([incoming()]);

    expect(issues).toEqual([]);
    expect(changes).toEqual([{ id: "new", building: "B", number: "101", before: null,
      after: values({ name: "Физика", mapKey: "n-101", mapVersionId: VERSION, verification: "verified", source: "plan" }) }]);
  });

  it("у ручного кабинета заполняются только пустые поля, расхождение названия — предупреждение", () => {
    const result = merge([incoming({ nameEn: "Physics", capacity: 30 })], [row({ name: "Кабинет Иванова", capacity: 20 })]);

    expect(codes(result)).toEqual(["warning room_name_differs"]);
    expect(result.changes[0].after).toMatchObject({ name: "Кабинет Иванова", nameEn: "Physics", capacity: 20, source: "manual", mapVersionId: VERSION });
  });

  it("расхождение этажа с ручным кабинетом — ошибка", () => {
    expect(codes(merge([incoming({ floor: 2 })], [row()]))).toEqual(["error room_floor_differs"]);
  });

  it("служебный в справочнике, открытый в плане — ошибка; наоборот — кабинет становится служебным", () => {
    expect(codes(merge([incoming()], [row({ access: "staff" })]))).toEqual(["error room_access_differs"]);
    expect(merge([incoming({ access: "staff" })], [row()]).changes[0].after.access).toBe("staff");
  });

  it("демо-план не помечает ручной кабинет проверенным, но скрывает его как демонстрационный", () => {
    expect(merge([incoming({ verified: false, isDemo: true })], [row()]).changes[0].after).toMatchObject({ verification: "unverified", isDemo: true });
  });

  describe("новая версия плана", () => {
    const written = values({ name: "Физика", mapKey: "n-101", mapVersionId: "v1", source: "plan", verification: "verified" });
    const current = row(written);

    it("кабинет, созданный импортом, обновляется целиком", () => {
      const result = merge([incoming({ name: "Химия", floor: 2 })], [current], [["r1", written]], [current]);
      expect(result.issues).toEqual([]);
      expect(result.changes[0].after).toMatchObject({ name: "Химия", floor: 2, mapVersionId: VERSION, source: "plan" });
    });

    it("исправленный вручную после публикации не затирается и дальше считается ручным", () => {
      const edited = row({ ...written, name: "Исправлено" });
      const result = merge([incoming({ name: "Химия" })], [edited], [["r1", written]], [edited]);
      expect(codes(result)).toEqual(["warning room_name_differs"]);
      expect(result.changes[0].after).toMatchObject({ name: "Исправлено", source: "manual" });
    });

    it("исчезнувшие кабинеты: созданный импортом отключается, ручной отвязывается", () => {
      const manual = row({ ...written, id: "r2", number: "102", source: "manual" });
      const { changes, counts } = merge([], [], [["r1", written], ["r2", { ...written, source: "manual" }]], [current, manual]);
      expect(changes.map((c) => c.after)).toEqual([
        { ...written, mapKey: null, mapVersionId: null, isActive: false },
        { ...written, mapKey: null, mapVersionId: null, source: "manual" },
      ]);
      expect(counts).toEqual({ created: 0, updated: 0, deactivated: 1, unlinked: 1 });
    });
  });
});

describe("Откат кабинетов", () => {
  const before = values({ name: "Старое" });
  const after = values({ name: "Новое", capacity: 5, mapVersionId: VERSION, mapKey: "k" });
  const revert = (current: RoomRow, created = false) =>
    revertRooms(VERSION, [{ id: "r1", building: "B", number: "101", before: created ? null : before, after }], [current]);

  it("возвращает прежние значения", () => {
    const result = revert(row(after));
    expect(result.changes[0].after).toEqual(before);
    expect(result.issues).toEqual([]);
  });

  it("поле, исправленное вручную, остаётся и попадает в отчёт", () => {
    const result = revert(row({ ...after, name: "Ручное" }));
    expect(result.changes[0].after).toEqual({ ...before, name: "Ручное" });
    expect(codes(result)).toEqual(["warning room_edited"]);
  });

  it("созданный кабинет отключается, но не удаляется", () => {
    expect(revert(row(after), true).changes[0].after).toEqual({ ...after, isActive: false, mapKey: null, mapVersionId: null });
  });

  it("созданный кабинет, который уже есть на плане другой версии, не отключается", () => {
    const result = revert(row({ ...after, mapVersionId: "v9" }), true);
    expect(result.changes).toEqual([]);
    expect(codes(result)).toEqual(["warning room_in_use"]);
  });

  const listed = new Set(["r1"]);

  it("созданный кабинет из опубликованного списка не отключается, только отвязывается от плана", () => {
    const result = revertRooms(VERSION, [{ id: "r1", building: "B", number: "101", before: null, after }], [row(after)], { listed });
    expect(result.changes[0].after).toEqual({ ...after, mapKey: null, mapVersionId: null });
    expect(result.counts).toEqual({ created: 0, updated: 0, deactivated: 0, unlinked: 1 });
    expect(codes(result)).toEqual(["warning room_listed"]);
  });

  it("кабинет из списка, включённый этой версией, не отключается откатом", () => {
    const off = { ...before, isActive: false };
    const result = revertRooms(VERSION, [{ id: "r1", building: "B", number: "101", before: off, after }], [row(after)], { listed });
    expect(result.changes[0].after).toEqual({ ...before, isActive: true });
    expect(codes(result)).toEqual(["warning room_listed"]);
  });

  describe("служебный кабинет откат открывает только с подтверждением", () => {
    const closed = { ...after, access: "staff" as const };
    const snapshot = [{ id: "r1", building: "B", number: "101", before, after: closed }];

    it("без подтверждения — ошибка", () => {
      expect(codes(revertRooms(VERSION, snapshot, [row(closed)]))).toEqual(["error room_access_reopened"]);
    });

    it("с подтверждением — предупреждение, доступ возвращается", () => {
      const result = revertRooms(VERSION, snapshot, [row(closed)], { allowReopen: true });
      expect(codes(result)).toEqual(["warning room_access_reopened"]);
      expect(result.changes[0].after.access).toBe("all");
    });

    it("отключаемый откатом кабинет никому не открывается", () => {
      const off = [{ id: "r1", building: "B", number: "101", before: { ...before, isActive: false }, after: closed }];
      expect(codes(revertRooms(VERSION, off, [row(closed)]))).toEqual([]);
    });
  });
});
