/**
 * BE-109: «меню на сегодня» — по московскому календарю, а не по UTC;
 * мок отдаёт приёмы пищи в том же порядке, что Postgres.
 */
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { CanteenMenu, MealType } from "../../src/domain/repositories/ICanteenMenuRepository";

const CREATED = new Date("2026-10-01T09:00:00.000Z");

function makeMenu(id: string, date: string, mealType: MealType): CanteenMenu {
  return {
    id,
    date: new Date(`${date}T00:00:00.000Z`),
    mealType,
    isActive: true,
    items: [],
    createdAt: CREATED,
    updatedAt: CREATED,
  };
}

async function emptyRepo(): Promise<MockCanteenMenuRepository> {
  const repo = new MockCanteenMenuRepository();
  for (const menu of (await repo.getTodaysMenu()).value) {
    await repo.deleteMenu(menu.id);
  }
  return repo;
}

describe("MockCanteenMenuRepository: меню на сегодня по Москве", () => {
  afterEach(() => jest.useRealTimers());

  it("в 22:00 UTC (01:00 МСК следующего дня) отдаёт меню московского дня", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-10-04T22:00:00.000Z"));
    const repo = await emptyRepo();
    await repo.save(makeMenu("utc-day", "2026-10-04", "LUNCH"));
    await repo.save(makeMenu("moscow-day", "2026-10-05", "LUNCH"));

    const menus = (await repo.getTodaysMenu()).value;

    expect(menus.map((m) => m.id)).toEqual(["moscow-day"]);
  });

  it("в 20:59 UTC (23:59 МСК) ещё отдаёт меню текущего дня", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-10-04T20:59:00.000Z"));
    const repo = await emptyRepo();
    await repo.save(makeMenu("today", "2026-10-04", "LUNCH"));
    await repo.save(makeMenu("tomorrow", "2026-10-05", "LUNCH"));

    expect((await repo.getTodaysMenu()).value.map((m) => m.id)).toEqual(["today"]);
  });

  it("демо-меню мока относится к московскому «сегодня»", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-10-04T22:30:00.000Z"));
    const repo = new MockCanteenMenuRepository();

    const menus = (await repo.getTodaysMenu()).value;

    expect(menus.map((m) => m.mealType)).toEqual(["BREAKFAST", "LUNCH"]);
    expect(menus.every((m) => m.date.toISOString() === "2026-10-05T00:00:00.000Z")).toBe(true);
  });

  it("getByDate сортирует приёмы пищи как Postgres: завтрак, обед, ужин, перекус", async () => {
    const repo = await emptyRepo();
    for (const mealType of ["SNACK", "DINNER", "BREAKFAST", "LUNCH"] as MealType[]) {
      await repo.save(makeMenu(mealType, "2026-10-05", mealType));
    }

    const menus = (await repo.getByDate(new Date("2026-10-05T00:00:00.000Z"))).value;

    expect(menus.map((m) => m.mealType)).toEqual(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
  });
});
