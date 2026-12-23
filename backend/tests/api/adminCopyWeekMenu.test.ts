/**
 * BE-94: копирование недели меню — только с понедельника на другой понедельник,
 * повтор не размножает меню, сбой БД не выглядит как успешное копирование.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { CanteenMenu, MealType } from "../../src/domain/repositories/ICanteenMenuRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const FROM = "2026-11-09";
const TO = "2026-11-16";
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

const staff = {
  Authorization: `Bearer ${signToken({ userId: "staff-1", email: "staff@primakov.school", role: "STAFF", permissions: [] })}`,
};

function menu(id: string, date: string, mealType: MealType, dish: string): CanteenMenu {
  const createdAt = day("2026-11-01");
  return {
    id,
    date: day(date),
    mealType,
    isActive: true,
    items: [{ id: `${id}-dish`, menuId: id, name: dish, isVegetarian: false, isVegan: false, displayOrder: 1, createdAt }],
    createdAt,
    updatedAt: createdAt,
  };
}

async function createApp() {
  const repo = new MockCanteenMenuRepository();
  await repo.save(menu("tue-lunch", "2026-11-10", "LUNCH", "Борщ"));
  await repo.save(menu("tue-dinner", "2026-11-10", "DINNER", "Плов"));
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      canteenMenuRepository: repo,
    })
  );
  app.use(errorHandlerMiddleware);
  const copy = (body: object = { fromWeekStart: FROM, toWeekStart: TO }) =>
    request(app).post("/api/admin/canteen/copy-week").set(staff).send(body);
  return { repo, copy };
}

describe("POST /api/admin/canteen/copy-week: проверка дат (BE-94)", () => {
  it.each([
    ["одна и та же неделя", { fromWeekStart: FROM, toWeekStart: FROM }],
    ["источник — не понедельник", { fromWeekStart: "2026-11-10", toWeekStart: TO }],
    ["цель — не понедельник", { fromWeekStart: FROM, toWeekStart: "2026-11-17" }],
    ["несуществующая дата", { fromWeekStart: FROM, toWeekStart: "2026-02-30" }],
    ["дата со временем", { fromWeekStart: FROM, toWeekStart: "2026-11-16T00:00:00Z" }],
    ["нет цели", { fromWeekStart: FROM }],
  ])("%s → 400, меню не копируются", async (_name, body) => {
    const { repo, copy } = await createApp();
    const create = jest.spyOn(repo, "createIfAbsent");

    const res = await copy(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(create).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/canteen/copy-week: повтор и сбои (BE-94)", () => {
  it("повторный вызов не создаёт дубли", async () => {
    const { repo, copy } = await createApp();

    const first = await copy();
    const second = await copy();

    expect(first.body.data).toEqual({ copiedMenusCount: 2, copiedItemsCount: 2, skippedMenusCount: 0 });
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ copiedMenusCount: 0, copiedItemsCount: 0, skippedMenusCount: 2 });
    expect((await repo.getByDate(day("2026-11-17"))).value).toHaveLength(2);
  });

  it("уже заведённый приём пищи не меняется, остальные копируются", async () => {
    const { repo, copy } = await createApp();
    await repo.save(menu("target-lunch", "2026-11-17", "LUNCH", "Солянка"));

    const res = await copy();

    expect(res.body.data).toEqual({ copiedMenusCount: 1, copiedItemsCount: 1, skippedMenusCount: 1 });
    const target = (await repo.getByDate(day("2026-11-17"))).value!;
    expect(target.map((m) => [m.mealType, m.items[0].name])).toEqual([["LUNCH", "Солянка"], ["DINNER", "Плов"]]);
  });

  it.each(["getByDate", "createIfAbsent"] as const)("сбой БД в %s → ошибка без внутреннего текста, а не успех", async (method) => {
    const { repo, copy } = await createApp();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(repo, method).mockResolvedValue(Result.fail<never>("relation canteen_menu does not exist"));

    const res = await copy();

    expect(res.status).toBe(500);
    expect(res.body.error.message).toBe("Internal server error");
  });
});
