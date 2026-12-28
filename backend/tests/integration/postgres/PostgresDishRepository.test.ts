/** BE-290: SQL списка блюд на настоящем Postgres. */
import { randomUUID } from "crypto";
import { PostgresDishRepository } from "../../../src/infrastructure/database/postgres/PostgresDishRepository";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import { Dish } from "../../../src/domain/entities/Dish";
import { DISH_NAME_TAKEN } from "../../../src/domain/repositories/IDishRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const dish = (fields: Partial<Dish> = {}): Dish => ({
  id: randomUUID(), name: "Борщ", nameEn: "Borscht", description: "Свёкла", descriptionEn: "Beetroot", category: "Супы",
  calories: 220, protein: 12.5, carbs: 18, fat: 9.5, weight: 300, price: 180.5, imageUrl: "https://a.test/1.png",
  isVegetarian: false, isVegan: false, allergens: ["молоко"], ...fields,
});

describeWithDb("PostgresDishRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresDishRepository;
  beforeAll(async () => {
    db = await createTestDatabase("dishes");
    repo = new PostgresDishRepository(db.pool);
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  /** Меню на день с одним пунктом, взятым из блюда. */
  async function serve(date: string, source: Dish): Promise<void> {
    const id = randomUUID();
    await db.pool.query("INSERT INTO canteen_menu (id, date, meal_type) VALUES ($1, $2, 'LUNCH')", [id, date]);
    await db.pool.query("INSERT INTO menu_items (id, menu_id, name, dish_id) VALUES ($1, $2, $3, $4)", [
      randomUUID(), id, source.name, source.id,
    ]);
  }

  it("сохраняет и читает все поля, сортирует по названию", async () => {
    const soup = dish();
    const empty = dish({
      name: "Айран", nameEn: null, description: null, descriptionEn: null, category: null, calories: null, protein: null,
      carbs: null, fat: null, weight: null, price: null, imageUrl: null, allergens: [],
    });
    await repo.create(soup);
    await repo.create(empty);

    expect((await repo.getAll()).value).toEqual([empty, soup]);
  });

  it("одинаковое название без учёта регистра занято, пока блюдо не убрано", async () => {
    const first = dish();
    await repo.create(first);
    expect((await repo.create(dish({ name: "БОРЩ" }))).error).toBe(DISH_NAME_TAKEN);

    expect((await repo.archive(first.id)).value).toBe(true);
    expect((await repo.archive(first.id)).value).toBe(false);
    expect((await repo.create(dish({ name: "БОРЩ" }))).isSuccess).toBe(true);
  });

  it("правка доходит до меню сегодняшнего и будущих дней, прошедшие не меняются", async () => {
    const soup = dish();
    await repo.create(soup);
    await serve("2026-12-27", soup);
    await serve("2026-12-28", soup);
    await serve("2026-12-29", soup);

    const updated = await repo.update({ ...soup, name: "Борщ постный", allergens: ["сельдерей"] }, "2026-12-28");

    expect(updated.value).toBe(true);
    const menus = new PostgresCanteenMenuRepository(db.pool);
    const onDay = async (day: string) => (await menus.getByDate(new Date(day))).value[0].items[0];
    expect((await onDay("2026-12-27")).name).toBe("Борщ");
    for (const day of ["2026-12-28", "2026-12-29"]) {
      expect(await onDay(day)).toMatchObject({
        name: "Борщ постный", nameEn: "Borscht", descriptionEn: "Beetroot", allergens: ["сельдерей"], dishId: soup.id, price: 180.5,
      });
    }
  });

  it("нет блюда — false; занятое название при правке — DISH_NAME_TAKEN", async () => {
    const soup = dish();
    const other = dish({ name: "Щи" });
    await repo.create(soup);
    await repo.create(other);
    expect((await repo.update(dish({ name: "Уха" }), "2026-12-28")).value).toBe(false);
    expect((await repo.update({ ...other, name: "борщ" }, "2026-12-28")).error).toBe(DISH_NAME_TAKEN);
  });

  it("ссылки на фото берёт и из списка, и из меню", async () => {
    const soup = dish();
    await repo.create(soup);
    await serve("2026-12-27", soup);
    await db.pool.query("UPDATE menu_items SET image_url = 'https://a.test/old.png'");
    expect((await repo.getImageUrls()).value.sort()).toEqual(["https://a.test/1.png", "https://a.test/old.png"]);
  });

  it("сбой БД — Result.fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = new PostgresDishRepository({
      query: () => Promise.reject(new Error("down")),
      connect: () => Promise.reject(new Error("down")),
    } as never);
    const results = await Promise.all([
      broken.getAll(), broken.create(dish()), broken.update(dish(), "2026-12-28"), broken.archive(randomUUID()), broken.getImageUrls(),
    ]);
    expect(results.every((result) => result.isFailure)).toBe(true);
  });
});
