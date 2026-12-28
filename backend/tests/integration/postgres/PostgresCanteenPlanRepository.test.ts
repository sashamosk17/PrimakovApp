/** BE-291, BE-292: SQL готовых меню и недель на настоящем Postgres. */
import { randomUUID } from "crypto";
import { PostgresCanteenPlanRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenPlanRepository";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import { PostgresDishRepository } from "../../../src/infrastructure/database/postgres/PostgresDishRepository";
import { PlanItem, PRESET_NAME_TAKEN, UNKNOWN_DISH } from "../../../src/domain/repositories/ICanteenPlanRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const WEEK = "2026-12-28";
const NEXT = "2027-01-04";

describeWithDb("PostgresCanteenPlanRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresCanteenPlanRepository;
  let dishes: PostgresDishRepository;
  let soup: string;
  let fish: string;

  beforeAll(async () => {
    db = await createTestDatabase("canteen_plan");
    repo = new PostgresCanteenPlanRepository(db.pool);
    dishes = new PostgresDishRepository(db.pool);
  }, 180_000);
  beforeEach(async () => {
    await db.truncateAll();
    [soup, fish] = [await addDish("Суп"), await addDish("Рыба")];
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  async function addDish(name: string): Promise<string> {
    const id = randomUUID();
    await dishes.create({
      id, name, nameEn: `${name} EN`, description: null, descriptionEn: null, category: null, calories: 100, protein: null,
      carbs: null, fat: null, weight: null, price: 10.5, imageUrl: null, isVegetarian: true, isVegan: false, allergens: ["рыба"],
    });
    return id;
  }
  const at = (dishId: string, day: number, mealType: PlanItem["mealType"] = "LUNCH"): PlanItem => ({ day, mealType, dishId });
  const plan = (weekStart: string, items: PlanItem[], isCustomized = false, presetId: string | null = null) =>
    ({ weekStart, items, isCustomized, presetId });

  it("готовое меню сохраняется по порядку, заменяется целиком и удаляется", async () => {
    const id = randomUUID();
    const items = [at(fish, 2), at(soup, 2), at(soup, 1, "DINNER")];
    expect((await repo.savePreset({ id, name: "Меню 1", items })).isSuccess).toBe(true);
    expect((await repo.getPresets()).value).toEqual([{ id, name: "Меню 1", items }]);

    await repo.savePreset({ id, name: "Меню А", items: [at(soup, 7)] });
    expect((await repo.getPresets()).value).toEqual([{ id, name: "Меню А", items: [at(soup, 7)] }]);
    expect((await repo.savePreset({ id: randomUUID(), name: "МЕНЮ а", items: [] })).error).toBe(PRESET_NAME_TAKEN);
    expect((await repo.savePreset({ id: randomUUID(), name: "Б", items: [at(randomUUID(), 1)] })).error).toBe(UNKNOWN_DISH);

    expect((await repo.deletePreset(id)).value).toBe(true);
    expect((await repo.deletePreset(id)).value).toBe(false);
    expect((await repo.getPresets()).value).toEqual([]);
  });

  it("неделя заполняется, приложение видит блюда со всеми полями", async () => {
    const presetId = randomUUID();
    await repo.savePreset({ id: presetId, name: "Меню 1", items: [] });
    await repo.fillWeeks([plan(WEEK, [at(fish, 1), at(soup, 1), at(soup, 7, "DINNER")], false, presetId)], WEEK);

    const [week, next] = (await repo.getWeeks(WEEK, 2)).value;
    expect(week).toEqual({
      weekStart: WEEK, presetId, isCustomized: false,
      items: [
        { ...at(fish, 1), name: "Рыба", nameEn: "Рыба EN" },
        { ...at(soup, 1), name: "Суп", nameEn: "Суп EN" },
        { ...at(soup, 7, "DINNER"), name: "Суп", nameEn: "Суп EN" },
      ],
    });
    expect(next).toEqual({ weekStart: NEXT, presetId: null, isCustomized: false, items: [] });
    const [lunch] = (await new PostgresCanteenMenuRepository(db.pool).getByDate(new Date(WEEK))).value;
    expect(lunch.items[0]).toMatchObject({ name: "Рыба", dishId: fish, calories: 100, price: 10.5, allergens: ["рыба"], isVegetarian: true });
  });

  it("прошедшие дни не меняются, остальные заменяются", async () => {
    await repo.fillWeeks([plan(WEEK, [at(soup, 1), at(soup, 5)])], WEEK);
    await repo.fillWeeks([plan(WEEK, [at(fish, 1), at(fish, 5)], true)], "2026-12-30");
    const [week] = (await repo.getWeeks(WEEK, 1)).value;
    expect(week.items.map(({ day, name }) => [day, name])).toEqual([[1, "Суп"], [5, "Рыба"]]);
  });

  it("неизвестное блюдо отменяет заполнение всех недель", async () => {
    const result = await repo.fillWeeks([plan(WEEK, [at(soup, 1)]), plan(NEXT, [at(randomUUID(), 1)])], WEEK);
    expect(result.error).toBe(UNKNOWN_DISH);
    expect((await repo.getWeeks(WEEK, 2)).value.map(({ items }) => items)).toEqual([[], []]);
  });

  it("меню, составленное до календаря, считается ручным; очищенная неделя — пустой", async () => {
    const menuId = randomUUID();
    const menus = new PostgresCanteenMenuRepository(db.pool);
    const now = new Date();
    await menus.save({ id: menuId, date: new Date("2027-01-05"), mealType: "LUNCH", isActive: true, createdAt: now, updatedAt: now, items: [
      { id: randomUUID(), menuId, name: "Плов", isVegetarian: false, isVegan: false, displayOrder: 1, createdAt: now },
    ] });
    const [week] = (await repo.getWeeks(NEXT, 1)).value;
    expect(week).toMatchObject({ presetId: null, isCustomized: true, items: [{ day: 2, name: "Плов", dishId: expect.any(String) }] });
    expect((await dishes.getAll()).value.map(({ name }) => name)).toContain("Плов");

    await repo.fillWeeks([plan(NEXT, [], true)], WEEK);
    expect((await repo.getWeeks(NEXT, 1)).value).toEqual([{ weekStart: NEXT, presetId: null, isCustomized: false, items: [] }]);
  });

  it("удалённое меню оставляет недели заполненными и ручными; убранное блюдо уходит из готовых меню", async () => {
    const presetId = randomUUID();
    await repo.savePreset({ id: presetId, name: "Меню 1", items: [at(soup, 1), at(fish, 1)] });
    await repo.fillWeeks([plan(WEEK, [at(soup, 1)], false, presetId)], WEEK);

    await dishes.archive(soup);
    expect((await repo.getPresets()).value[0].items).toEqual([at(fish, 1)]);
    await repo.deletePreset(presetId);
    expect((await repo.getWeeks(WEEK, 1)).value[0]).toMatchObject({ presetId: null, isCustomized: true, items: [{ name: "Суп" }] });
  });

  it("блюдо добавляется в конец приёма пищи, неделя становится ручной", async () => {
    await repo.fillWeeks([plan(WEEK, [at(soup, 7)])], WEEK);
    expect((await repo.addItem("2027-01-03", "LUNCH", fish)).value).toEqual({ id: expect.any(String) });
    expect((await repo.addItem("2027-01-03", "LUNCH", randomUUID())).error).toBe(UNKNOWN_DISH);
    expect((await repo.getWeeks(WEEK, 1)).value[0]).toMatchObject({ isCustomized: true, items: [{ day: 7, name: "Суп" }, { day: 7, name: "Рыба" }] });
  });

  it("одновременные заполнения одной недели не сталкиваются", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => repo.fillWeeks([plan(WEEK, [at(i % 2 ? soup : fish, 1)])], WEEK)));
    expect(results.every((result) => result.isSuccess)).toBe(true);
    expect((await repo.getWeeks(WEEK, 1)).value[0].items).toHaveLength(1);
  });
});
