/** BE-293: импорт меню из Excel по общему правилу импорта. */
import express from "express";
import request from "supertest";
import writeExcelFile from "write-excel-file/universal";
import { readSheet } from "read-excel-file/node";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockDishRepository } from "../../src/infrastructure/database/memory/MockDishRepository";
import { MockCanteenPlanRepository } from "../../src/infrastructure/database/memory/MockCanteenPlanRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { MENU_IMPORT_COLUMNS, parseMenuRow } from "../../src/application/canteen/menuImportSheet";
import { mondayOf, addDays } from "../../src/application/canteen/weekDates";
import { moscowDateKey } from "../../src/shared/utils/moscowTime";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const HEADERS = Object.values(MENU_IMPORT_COLUMNS);
const NEXT_MONDAY = addDays(mondayOf(moscowDateKey(new Date())), 7);
type Cell = string | number | null;

/** Недостающие справа ячейки пустые. */
const workbook = async (rows: Cell[][]): Promise<Buffer> => {
  const wide = [HEADERS, ...rows].map((row) => HEADERS.map((_, i) => (row[i] == null ? null : { value: row[i] })));
  return Buffer.from(await (await writeExcelFile(wide as never).toBlob()).arrayBuffer());
};
const as = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "a@primakov.school", role, permissions: [] })}`,
});

function setup() {
  const names: Record<string, string> = {};
  const dishes = new MockDishRepository();
  const createDish = dishes.create.bind(dishes);
  dishes.create = (dish) => {
    names[dish.id] = dish.name;
    return createDish(dish);
  };
  const plan = new MockCanteenPlanRepository(names);
  const auditRepository = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    auditRepository,
    dishRepository: dishes,
    canteenPlanRepository: plan,
    spreadsheet: new XlsxSpreadsheet(),
  }));
  app.use(errorHandlerMiddleware);
  const post = (path: string, file: Buffer, role: Role = "STAFF") =>
    request(app).post(`/api/admin/canteen/import${path}`).set(as(role)).set("Content-Type", "application/octet-stream").send(file);
  const week = async () => (await plan.getWeeks(NEXT_MONDAY, 1)).value[0];
  const dishNames = async () => (await dishes.getAll()).value.map(({ name }) => name);
  return { app, post, week, dishNames, auditRepository };
}

const soup: Cell[] = [NEXT_MONDAY, "Обед", "Борщ", "Borscht", "Супы", "Свёкла", "Beetroot", 220, "12,5", 9, 18, 300, 180, "Молоко, глютен"];

describe("Импорт меню из Excel (BE-293)", () => {
  it("шаблон содержит только шапку", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/admin/canteen/import/template").set(as("STAFF")).buffer(true)
      .parse((r, done) => { const parts: Buffer[] = []; r.on("data", (c: Buffer) => parts.push(c)); r.on("end", () => done(null, Buffer.concat(parts))); });
    expect(await readSheet(res.body)).toEqual([HEADERS]);
  });

  it("предпросмотр помечает незнакомые блюда и ничего не пишет", async () => {
    const { post, week, dishNames } = setup();
    const res = await post("/preview", await workbook([soup, [addDays(NEXT_MONDAY, 1), "обед", "Борщ"]]));
    expect(res.status).toBe(200);
    expect(res.body.data.rows).toMatchObject([{ status: "new", note: "new_dish" }, { status: "new", note: "new_dish" }]);
    expect([await dishNames(), (await week()).items]).toEqual([[], []]);
  });

  it("подтверждение заводит блюдо один раз и добавляет его в дни; повтор файла не создаёт дубли", async () => {
    const { post, week, dishNames } = setup();
    const file = await workbook([soup, [addDays(NEXT_MONDAY, 1), "обед", "борщ"], [NEXT_MONDAY, "Завтрак", "Каша"]]);

    expect((await post("", file)).body.data).toEqual({ created: 3, skipped: 0 });
    expect(await dishNames()).toEqual(["Борщ", "Каша"]);
    expect((await week()).items.map(({ day, mealType, name }) => [day, mealType, name])).toEqual([
      [1, "LUNCH", "Борщ"], [2, "LUNCH", "Борщ"], [1, "BREAKFAST", "Каша"],
    ]);
    expect((await week()).isCustomized).toBe(true);

    expect((await post("", file)).body.data).toEqual({ created: 0, skipped: 3 });
    const preview = await post("/preview", file);
    expect(preview.body.data.summary).toEqual({ new: 0, duplicate: 3, error: 0 });
  });

  it("ошибка в одной строке — не пишется ничего", async () => {
    const { post, week, dishNames } = setup();
    const file = await workbook([soup, ["2020-01-01", "Ланч", "", null, null, null, null, "много"]]);
    expect((await post("", file)).status).toBe(400);
    const codes = (await post("/preview", file)).body.data.rows[1].errors.map((e: { code: string }) => e.code).sort();
    expect(codes).toEqual(["meal", "menu_date", "number", "required"]);
    expect([await dishNames(), (await week()).items]).toEqual([[], []]);
  });

  it("поля нового блюда разбираются с запятой в дробях и списком аллергенов", () => {
    const values = Object.fromEntries(Object.keys(MENU_IMPORT_COLUMNS).map((key, i) => [key, soup[i]]));
    expect(parseMenuRow(values as never).data?.dish).toMatchObject({
      nameEn: "Borscht", protein: 12.5, price: 180, allergens: ["молоко", "глютен"], imageUrl: null, isVegan: false,
    });
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s — 403", async (role) => {
    const { app, post } = setup();
    const file = await workbook([soup]);
    expect((await post("", file, role)).status).toBe(403);
    expect((await post("/preview", file, role)).status).toBe(403);
    expect((await request(app).get("/api/admin/canteen/import/template").set(as(role))).status).toBe(403);
  });
});
