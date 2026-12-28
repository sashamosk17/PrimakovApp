/**
 * SQL PostgresCanteenMenuRepository на настоящем Postgres (BE-43h).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import {
  CanteenMenu,
  MENU_ITEM_NOT_FOUND,
  MENU_NOT_FOUND,
  MENU_SLOT_TAKEN,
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
  afterAll(() => db?.drop(), 180_000);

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
    expect(menu.items).toEqual([{ ...item, createdAt: expect.any(Date), dishId: expect.any(String) }]);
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

    expect((await repo.updateDetails(id, await load(id))).isSuccess).toBe(true);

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
    for (const mealType of ["SNACK", "BREAKFAST", "LUNCH"] as MealType[]) {
      const id = randomUUID();
      const items = [
        makeItem(id, { name: "второе", displayOrder: 2 }),
        makeItem(id, { name: "первое", displayOrder: 1 }),
      ];
      await save(makeMenu({ id, mealType, items }));
    }
    await save(makeMenu({ mealType: "DINNER", isActive: false }));
    await save(makeMenu({ date: new Date("2026-10-06T00:00:00.000Z") }));

    const menus = (await repo.getByDate(DAY)).value;

    expect(menus.map((m) => m.mealType)).toEqual(["BREAKFAST", "LUNCH", "SNACK"]);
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

  it("updateDetails меняет поля, не трогая блюда; без isActive видимость прежняя", async () => {
    const id = randomUUID();
    await save(makeMenu({ id, isActive: false, items: [makeItem(id)] }));

    const updated = (await repo.updateDetails(id, { date: DAY, mealType: "DINNER" })).value!;

    expect(updated).toEqual(await load(id));
    expect(updated).toMatchObject({ mealType: "DINNER", isActive: false });
    expect(updated.items.map((i) => i.name)).toEqual(["Борщ"]);
    expect(updated.updatedAt.getTime()).toBeGreaterThan(updated.createdAt.getTime());
  });

  it("updateDetails: null для неизвестного id и не-UUID, занятые дата и приём пищи — MENU_SLOT_TAKEN", async () => {
    const { id } = await save(makeMenu());
    await save(makeMenu({ mealType: "DINNER", isActive: false }));
    const details = { date: DAY, mealType: "DINNER" as const };

    expect((await repo.updateDetails(randomUUID(), details)).value).toBeNull();
    expect((await repo.updateDetails("abc", details)).value).toBeNull();
    expect((await repo.updateDetails(id, details)).error).toBe(MENU_SLOT_TAKEN);
    expect((await repo.save(makeMenu())).error).toBe(MENU_SLOT_TAKEN);
  });

  it("save откатывается целиком и возвращает соединение в пул", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const id = randomUUID();
    const bad = (menuId: string): MenuItem[] => [makeItem(menuId, { name: "x".repeat(256) })];

    expect((await repo.save(makeMenu({ id, items: bad(id) }))).isFailure).toBe(true);
    expect((await repo.findById(id)).value).toBeNull();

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

    expect((await repo.deleteMenu("abc")).isFailure).toBe(true);

    const query = jest.spyOn(db.pool, "query").mockRejectedValue(new Error("connection lost") as never);
    const added = await repo.addMenuItem(orphan);
    const updated = await repo.updateMenuItem(orphan);
    const removed = await repo.removeMenuItem(orphan.id);
    query.mockRestore();
    expect(added.error).toBe("Failed to add menu item");
    expect(updated.error).toBe("Failed to update menu item");
    expect(removed.error).toBe("Failed to remove menu item");
  });

  it("addMenuItem: меню уже удалено — MENU_NOT_FOUND (BE-217)", async () => {
    const { id } = await save(makeMenu());
    await repo.deleteMenu(id);

    expect((await repo.addMenuItem(makeItem(id))).error).toBe(MENU_NOT_FOUND);
  });

  it("updateMenuItem и removeMenuItem: нет блюда, уже удалено или не-UUID — MENU_ITEM_NOT_FOUND (BE-173)", async () => {
    const id = randomUUID();
    const item = makeItem(id);
    await save(makeMenu({ id, items: [item] }));
    await repo.removeMenuItem(item.id);

    for (const itemId of [randomUUID(), item.id, "abc"]) {
      expect((await repo.updateMenuItem({ ...item, id: itemId })).error).toBe(MENU_ITEM_NOT_FOUND);
      expect((await repo.removeMenuItem(itemId)).error).toBe(MENU_ITEM_NOT_FOUND);
    }
  });

  it("параллельное удаление блюда: успех только у одного запроса (BE-173)", async () => {
    const id = randomUUID();
    const item = makeItem(id);
    await save(makeMenu({ id, items: [item] }));

    const results = await Promise.all([repo.removeMenuItem(item.id), repo.removeMenuItem(item.id)]);

    expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
    expect(results.find((r) => r.isFailure)?.error).toBe(MENU_ITEM_NOT_FOUND);
  });
});
