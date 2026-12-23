/**
 * MockAuditRepository ведёт себя как PostgresAuditRepository (BE-111):
 * фильтры по датам, порядок (created_at DESC, id DESC), границы limit/offset и count без limit.
 */
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { AuditLogEntry } from "../../src/domain/repositories/IAuditRepository";

const day = (n: number): Date => new Date(Date.UTC(2026, 9, n, 12));

const entry = (id: string, createdAt: Date, fields: Partial<AuditLogEntry> = {}): AuditLogEntry => ({
  id,
  userId: "u1",
  action: "UPDATE",
  entity: "USER",
  createdAt,
  ...fields,
});

describe("MockAuditRepository", () => {
  it("getRecent и count фильтруют по датам, границы включены", async () => {
    const repo = new MockAuditRepository([
      entry("a1", day(1)),
      entry("a2", day(2)),
      entry("a3", day(3)),
      entry("a4", day(4)),
    ]);
    const range = { fromDate: day(2), toDate: day(3) };

    const result = await repo.getRecent(range);
    const total = await repo.count(range);

    expect(result.value!.map((e) => e.id)).toEqual(["a3", "a2"]);
    expect(total.value).toBe(2);
  });

  it("count не ограничен limit и offset", async () => {
    const logs = Array.from({ length: 60 }, (_, i) => entry(`a${i}`, day(1)));
    const repo = new MockAuditRepository(logs);

    expect((await repo.count()).value).toBe(60);
    expect((await repo.count({ limit: 1, offset: 5 })).value).toBe(60);
    expect((await repo.count({ entity: "GRADE" })).value).toBe(0);
  });

  it("getRecent: новые первыми, при равном времени id по убыванию", async () => {
    const repo = new MockAuditRepository([
      entry("b", day(2)),
      entry("a", day(1)),
      entry("c", day(2)),
      entry("d", day(3)),
    ]);

    const result = await repo.getRecent();

    expect(result.value!.map((e) => e.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("getRecent: limit по умолчанию 50, не больше 200, отрицательные значения поджимаются", async () => {
    const logs = Array.from({ length: 201 }, (_, i) =>
      entry(`id-${String(i).padStart(3, "0")}`, new Date(day(1).getTime() + i * 1000)),
    );
    const repo = new MockAuditRepository(logs);
    const ids = async (options: { limit?: number; offset?: number }) =>
      (await repo.getRecent(options)).value!.map((e) => e.id);

    expect(await ids({ limit: 2, offset: 1 })).toEqual(["id-199", "id-198"]);
    expect(await ids({})).toHaveLength(50);
    expect(await ids({ limit: 1000 })).toHaveLength(200);
    expect(await ids({ limit: -5, offset: -5 })).toEqual(["id-200"]);
  });
});
