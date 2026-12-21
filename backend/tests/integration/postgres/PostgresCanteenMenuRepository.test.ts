/**
 * SQL PostgresCanteenMenuRepository на настоящем Postgres (BE-43h).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import {
  CanteenMenu,
  MealType,
  MenuItem,
} from "../../../src/domain/repositories/ICanteenMenuRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const DAY = new Date("2026-10-05T00:00:00.000Z");
const CREATED = new Date("2026-10-01T09:00:00.000Z");

function makeItem(menuId: string, fields: Partial<MenuItem> = {}): MenuItem {
  return {
    id: randomUUID(),
    menuId,
    name: "Борщ",
    isVegetarian: false,
    isVegan: false,
    displayOrder: 0,
    createdAt: CREATED,
    ...fields,
  };
}

function makeMenu(fields: Partial<CanteenMenu> = {}): CanteenMenu {
  return {
    id: randomUUID(),
    date: DAY,
    mealType: "LUNCH",
    isActive: true,
    items: [],
    createdAt: CREATED,
    updatedAt: CREATED,
    ...fields,
  };
}

describeWithDb("PostgresCanteenMenuRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresCanteenMenuRepository;

  beforeAll(async () => {
    db = await createTestDatabase("canteen_repo");
    repo = new PostgresCanteenMenuRepository(db.pool);
  }, 180_000);

  beforeEach(() => db.truncateAll());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  afterAll(() => db?.drop());

  const save = async (menu: CanteenMenu): Promise<CanteenMenu> => {
    expect((await repo.save(menu)).isSuccess).toBe(true);
    return menu;
  };
  const load = async (id: string): Promise<CanteenMenu> => (await repo.findById(id)).value!;

  it("сохраняет меню и читает все поля блюда", async () => {
    const id = randomUUID();
    const item = makeItem(id, {
      description: "Со сметаной",
      category: "Первое",
      calories: 250,
      protein: 8.5,
      carbs: 20.25,
      fat: 9,
      weight: 300,
      price: 120.5,
      imageUrl: "https://example.org/borsch.png",
      isVegetarian: true,
      isVegan: true,
      allergens: ["молоко", "сельдерей"],
      displayOrder: 2,
    });
    await save(makeMenu({ id, items: [item] }));

    const menu = await load(id);

    expect(menu).toMatchObject({ id, date: DAY, mealType: "LUNCH", isActive: true });
    expect(menu.items).toEqual([{ ...item, createdAt: expect.any(Date) }]);
  });

  it("незаданные дробные поля блюда читаются как пустые", async () => {
    const id = randomUUID();
    await save(makeMenu({ id, items: [makeItem(id)] }));

    const [saved] = (await load(id)).items;

    expect([saved.protein, saved.carbs, saved.fat, saved.price]).toEqual(Array(4).fill(undefined));
  });

  it("не превращает нулевые значения блюда в пустые", async () => {
    const id = randomUUID();
    const zeros = { calories: 0, protein: 0, carbs: 0, fat: 0, weight: 0, price: 0 };
    const item = makeItem(id, zeros);
    await save(makeMenu({ id, items: [item] }));

    expect((await load(id)).items[0]).toMatchObject(zeros);

    expect((await repo.updateMenuItem(item)).isSuccess).toBe(true);
    expect((await load(id)).items[0]).toMatchObject(zeros);
  });

  it("повторное сохранение прочитанного меню не сдвигает дату", async () => {
    const { id } = await save(makeMenu());

    expect((await repo.update(await load(id))).isSuccess).toBe(true);

    const { rows } = await db.pool.query("SELECT date::text AS date FROM canteen_menu");
    expect(rows).toEqual([{ date: "2026-10-05" }]);
  });

  it("findById: null для неизвестного id и не-UUID, сбой БД — fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.findById(randomUUID())).value).toBeNull();
    expect((await repo.findById("abc")).value).toBeNull();
    const query = jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);
    expect((await repo.findById(randomUUID())).isFailure).toBe(true);
    query.mockRestore();
  });

  it("getByDate отдаёт активные меню дня по порядку приёмов пищи, блюда по displayOrder", async () => {
    for (const mealType of ["SNACK", "DINNER", "BREAKFAST", "LUNCH"] as MealType[]) {
      const id = randomUUID();
      const items = [
        makeItem(id, { name: "второе", displayOrder: 2 }),
        makeItem(id, { name: "первое", displayOrder: 1 }),
      ];
      await save(makeMenu({ id, mealType, items }));
    }
    await save(makeMenu({ isActive: false }));
    await save(makeMenu({ date: new Date("2026-10-06T00:00:00.000Z") }));

    const menus = (await repo.getByDate(DAY)).value;

    expect(menus.map((m) => m.mealType)).toEqual(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
    expect(menus[0].items.map((i) => i.name)).toEqual(["первое", "второе"]);
  });

  it("getByDateAndMealType находит только активное меню нужного приёма пищи", async () => {
    const { id } = await save(makeMenu());
    await save(makeMenu({ mealType: "DINNER", isActive: false }));

    expect((await repo.getByDateAndMealType(DAY, "LUNCH")).value?.id).toBe(id);
    expect((await repo.getByDateAndMealType(DAY, "DINNER")).value).toBeNull();
  });

  it("getTodaysMenu берёт меню текущего дня", async () => {
    const { id } = await save(makeMenu());
    jest
      .useFakeTimers({
        doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout"],
      })
      .setSystemTime(new Date("2026-10-05T12:00:00.000Z"));

    expect((await repo.getTodaysMenu()).value.map((m) => m.id)).toEqual([id]);
  });

  it("getTodaysMenu в 22:00 UTC берёт меню следующего дня по Москве (BE-109)", async () => {
    await save(makeMenu());
    const { id } = await save(makeMenu({ date: new Date("2026-10-06T00:00:00.000Z") }));
    jest
      .useFakeTimers({
        doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout"],
      })
      .setSystemTime(new Date("2026-10-05T22:00:00.000Z"));

    expect((await repo.getTodaysMenu()).value.map((m) => m.id)).toEqual([id]);
  });

  it("update заменяет поля и блюда", async () => {
    const id = randomUUID();
    await save(makeMenu({ id, items: [makeItem(id)] }));
    const next = makeMenu({
      id,
      mealType: "DINNER",
      isActive: false,
      items: [makeItem(id, { name: "Плов" })],
    });

    expect((await repo.update(next)).isSuccess).toBe(true);

    const menu = await load(id);
    expect(menu).toMatchObject({ mealType: "DINNER", isActive: false });
    expect(menu.items.map((i) => i.name)).toEqual(["Плов"]);
    expect(menu.updatedAt.getTime()).toBeGreaterThan(menu.createdAt.getTime());
  });

  it("save и update откатываются целиком и возвращают соединение в пул", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const id = randomUUID();
    const bad = (menuId: string): MenuItem[] => [makeItem(menuId, { name: "x".repeat(256) })];

    expect((await repo.save(makeMenu({ id, items: bad(id) }))).isFailure).toBe(true);
    expect((await repo.findById(id)).value).toBeNull();

    await save(makeMenu({ id, items: [makeItem(id)] }));
    expect((await repo.update(makeMenu({ id, items: bad(id) }))).isFailure).toBe(true);
    expect((await load(id)).items.map((i) => i.name)).toEqual(["Борщ"]);
    expect(db.pool.idleCount).toBe(db.pool.totalCount);
  });

  it("addMenuItem, updateMenuItem и removeMenuItem меняют блюда меню", async () => {
    const { id } = await save(makeMenu());
    const item = makeItem(id);

    expect((await repo.addMenuItem(item)).isSuccess).toBe(true);
    expect((await repo.updateMenuItem({ ...item, name: "Щи" })).isSuccess).toBe(true);
    expect((await load(id)).items.map((i) => i.name)).toEqual(["Щи"]);

    expect((await repo.removeMenuItem(item.id)).isSuccess).toBe(true);
    expect((await load(id)).items).toEqual([]);
  });

  it("deleteMenu удаляет меню вместе с блюдами", async () => {
    const id = randomUUID();
    await save(makeMenu({ id, items: [makeItem(id)] }));

    expect((await repo.deleteMenu(id)).isSuccess).toBe(true);

    const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM menu_items");
    expect(rows[0].n).toBe(0);
    expect((await repo.findById(id)).value).toBeNull();
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const orphan = makeItem(randomUUID());

    expect((await repo.addMenuItem(orphan)).isFailure).toBe(true);
    expect((await repo.updateMenuItem({ ...orphan, id: "abc" })).isFailure).toBe(true);
    expect((await repo.removeMenuItem("abc")).isFailure).toBe(true);
    expect((await repo.deleteMenu("abc")).isFailure).toBe(true);
  });
});
