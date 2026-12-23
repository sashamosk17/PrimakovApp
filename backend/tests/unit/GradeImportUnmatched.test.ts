/** BE-221: ненайденный ученик попадает в unmatchedStudents один раз, как бы ни был записан класс. */
import { AdminImportMeshGradesUseCase } from "../../src/application/grades/AdminImportMeshGradesUseCase";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

async function unmatched(...students: [group: string, name: string][]) {
  const useCase = new AdminImportMeshGradesUseCase(new MockGradeRepository(), new MockUserRepository());
  const csvData = students.map(([group, name]) => `${group};${name};Алгебра;5`).join("\n");
  return (await useCase.execute({ csvData })).value.unmatchedStudents;
}

describe("Ненайденные ученики в импорте МЭШ (BE-221)", () => {
  it("разное написание класса и имени — одна запись с первым написанием", async () => {
    const result = await unmatched(
      ["10А", "Неизвестный Пётр"],
      ["10-А", "Неизвестный Пётр"],
      ["10 a", "неизвестный  петр"]
    );

    expect(result).toEqual(["10А - Неизвестный Пётр"]);
  });

  it("разные ученики и разные классы не склеиваются", async () => {
    const result = await unmatched(
      ["10А", "Неизвестный Пётр"],
      ["10Б", "Неизвестный Пётр"],
      ["10А", "Неизвестный Павел"],
      ["1-1А", "Неизвестный Пётр"],
      ["11А", "Неизвестный Пётр"]
    );

    expect(result).toHaveLength(5);
  });
});
