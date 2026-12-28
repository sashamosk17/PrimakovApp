/** BE-291, BE-292: готовые меню и заполнение недель. «Сегодня» — среда 30.12.2026. */
import { ManageMenuPresetsUseCase, PRESET_NOT_FOUND } from "../../src/application/canteen/ManageMenuPresetsUseCase";
import { ManageCanteenWeeksUseCase, WEEK_IS_PAST } from "../../src/application/canteen/ManageCanteenWeeksUseCase";
import { MockCanteenPlanRepository } from "../../src/infrastructure/database/memory/MockCanteenPlanRepository";
import { PlanItem, UNKNOWN_DISH } from "../../src/domain/repositories/ICanteenPlanRepository";

const NOW = new Date("2026-12-30T10:00:00Z");
const THIS = "2026-12-28";
const NEXT = "2027-01-04";
const lunch = (dishId: string, day = 1): PlanItem => ({ day, mealType: "LUNCH", dishId });

async function setup() {
  const repo = new MockCanteenPlanRepository({ soup: "Суп", fish: "Рыба", meat: "Мясо" });
  const presets = new ManageMenuPresetsUseCase(repo);
  const weeks = new ManageCanteenWeeksUseCase(repo);
  const ids: string[] = [];
  for (const dish of ["soup", "fish", "meat"]) {
    ids.push((await presets.create({ name: `Меню ${dish}`, items: [lunch(dish, 1), lunch(dish, 5)] })).value.id);
  }
  const read = async (from = THIS, count = 4) => (await weeks.list(from, count)).value;
  const names = async (from = THIS, count = 4) =>
    (await read(from, count)).map((week) => week.items.map(({ day, name }) => `${day}:${name}`).join(" "));
  const assign = (from: string, to: string, presetIds = ids, overwrite = false) =>
    weeks.assign({ from, to, presetIds, overwrite }, NOW);
  return { repo, presets, weeks, ids, read, names, assign };
}

describe("Расстановка готовых меню по неделям", () => {
  it("меню идут по очереди 1–2–3–1; прошедшие дни текущей недели не заполняются", async () => {
    const { assign, names, read, ids } = await setup();

    const result = await assign(THIS, "2027-01-18");

    expect(result.value).toEqual({ filled: 4, skipped: 0 });
    expect(await names()).toEqual(["5:Суп", "1:Рыба 5:Рыба", "1:Мясо 5:Мясо", "1:Суп 5:Суп"]);
    expect((await read()).map(({ presetId }) => presetId)).toEqual([ids[0], ids[1], ids[2], ids[0]]);
  });

  it("неделя, изменённая вручную, пропускается и занимает своё место в очереди", async () => {
    const { assign, names, weeks } = await setup();
    await weeks.save(NEXT, [lunch("soup", 2)], NOW);

    expect((await assign(THIS, "2027-01-11")).value).toEqual({ filled: 2, skipped: 1 });
    expect(await names(THIS, 3)).toEqual(["5:Суп", "2:Суп", "1:Мясо 5:Мясо"]);

    expect((await assign(THIS, "2027-01-11", undefined, true)).value).toEqual({ filled: 3, skipped: 0 });
    expect((await names(THIS, 3))[1]).toBe("1:Рыба 5:Рыба");
  });

  it("прошедшая неделя и чужой id — отказ без изменений", async () => {
    const { assign, names } = await setup();
    expect((await assign("2026-12-21", NEXT)).error).toBe(WEEK_IS_PAST);
    expect((await assign(THIS, NEXT, ["missing"])).error).toBe(PRESET_NOT_FOUND);
    expect(await names(THIS, 2)).toEqual(["", ""]);
  });
});

describe("Правка недели и готового меню", () => {
  it("правка недели не меняет готовое меню", async () => {
    const { assign, weeks, presets, read, ids } = await setup();
    await assign(NEXT, NEXT);

    await weeks.save(NEXT, [lunch("meat", 3)], NOW);

    const [week] = await read(NEXT, 1);
    expect(week).toMatchObject({ presetId: ids[0], isCustomized: true, items: [{ day: 3, name: "Мясо" }] });
    const preset = (await presets.list()).value.find(({ id }) => id === ids[0]);
    expect(preset?.items).toEqual([lunch("soup", 1), lunch("soup", 5)]);
  });

  it("правка готового меню меняет будущие недели, но не прошедшие дни и не изменённые вручную", async () => {
    const { repo, assign, weeks, presets, names, ids } = await setup();
    await repo.fillWeeks([{ weekStart: THIS, presetId: ids[0], isCustomized: false, items: [lunch("soup", 1), lunch("soup", 5)] }], THIS);
    await assign(NEXT, "2027-01-11", [ids[0]]);
    await weeks.save("2027-01-11", [lunch("fish", 2)], NOW);

    await presets.update(ids[0], { name: "Меню 1", items: [lunch("meat", 1), lunch("meat", 5)] }, NOW);

    expect(await names(THIS, 3)).toEqual(["1:Суп 5:Мясо", "1:Мясо 5:Мясо", "2:Рыба"]);
  });

  it("очищенная неделя снова считается пустой, и её можно заполнить", async () => {
    const { assign, weeks, read } = await setup();
    await weeks.save(NEXT, [lunch("soup")], NOW);
    await weeks.save(NEXT, [], NOW);
    expect(await read(NEXT, 1)).toEqual([{ weekStart: NEXT, presetId: null, isCustomized: false, items: [] }]);
    expect((await assign(NEXT, NEXT)).value.filled).toBe(1);
  });

  it("удалённое готовое меню остаётся в заполненных неделях", async () => {
    const { assign, presets, names, read, ids } = await setup();
    await assign(NEXT, NEXT);
    expect((await presets.remove(ids[0])).isSuccess).toBe(true);
    expect(await names(NEXT, 1)).toEqual(["1:Суп 5:Суп"]);
    expect((await read(NEXT, 1))[0]).toMatchObject({ presetId: null, isCustomized: true });
    expect((await presets.remove(ids[0])).error).toBe(PRESET_NOT_FOUND);
  });

  it("неизвестное блюдо и прошедшая неделя — отказ", async () => {
    const { weeks, presets } = await setup();
    expect((await weeks.save(NEXT, [lunch("nope")], NOW)).error).toBe(UNKNOWN_DISH);
    expect((await weeks.save("2026-12-21", [], NOW)).error).toBe(WEEK_IS_PAST);
    expect((await presets.create({ name: "Меню", items: [lunch("nope")] })).error).toBe(UNKNOWN_DISH);
  });
});
