import { Grade } from "../../src/domain/entities/Grade";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";

const STUDENT = "student-1";
const DATE = "2026-10-01T10:00:00.000Z";
const PERIODS = ["1 триместр", "2 триместр", "3 триместр", "1 триместр 2026", "Итог", "Годовая аттестация", "Модуль_А%"];

// Те же правила проверяет на SQL tests/integration/postgres/PostgresGradeRepository.test.ts.
describe("MockGradeRepository фильтрует период как Postgres (BE-195)", () => {
  let repo: MockGradeRepository;

  beforeEach(async () => {
    repo = new MockGradeRepository();
    await repo.saveBatch([
      ...PERIODS.map((period, i) => new Grade(`g-${i}`, STUDENT, "s-1", "Алгебра", 5, 1, DATE, period)),
      new Grade("g-other", "student-2", "s-1", "Алгебра", 5, 1, DATE, "2 триместр"),
    ]);
  });

  const periodsFor = async (period?: string): Promise<string[]> =>
    (await repo.findByStudentAndPeriod(STUDENT, period)).map((g) => g.period);

  it.each<[string, string[]]>([
    ["2", ["2 триместр"]],
    ["2 триместр", ["2 триместр"]],
    ["2-й триместр 2026", ["2 триместр"]],
    ["1 триместр", ["1 триместр", "1 триместр 2026"]],
    ["Итог", ["Итог", "Годовая аттестация"]],
    ["ИТОГОВЫЕ", ["Итог", "Годовая аттестация"]],
    ["год", ["Годовая аттестация"]],
    ["ТРИМЕСТР", ["1 триместр", "2 триместр", "3 триместр", "1 триместр 2026"]],
    ["2026", ["1 триместр 2026"]],
    ["модуль_", ["Модуль_А%"]],
    ["%", ["Модуль_А%"]],
    ["\\", []],
    ["Четверть", []],
  ])("«%s»", async (period, expected) => {
    await expect(periodsFor(period)).resolves.toEqual(expected);
  });

  it("без периода и с пустой строкой возвращает все оценки ученика", async () => {
    await expect(periodsFor()).resolves.toEqual(PERIODS);
    await expect(periodsFor("")).resolves.toEqual(PERIODS);
  });

  it("сводка по предметам использует тот же фильтр", async () => {
    const [summary] = await repo.getStudentSummary(STUDENT, "2");
    expect(summary.grades.map((g) => g.period)).toEqual(["2 триместр"]);
  });
});
