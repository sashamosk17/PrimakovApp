import type { HouseStudent, IHouseRepository } from "../../domain/repositories/IHouseRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";
import type { ImportSpec } from "../import/SheetImport";
import { AwardHousePointsUseCase } from "./AwardHousePointsUseCase";
import { HOUSE_IMPORT_COLUMNS, HouseImportColumn, HouseImportData, parseHouseRow } from "./houseImportSheet";

/* ponytail: повторы сверяются со всей лентой в памяти; станет большой — выборка по дням из файла. */
const ALL_AWARDS = 100_000;

interface AwardKey {
  house: string;
  points: number;
  category: string;
  reason: string;
  studentId?: string;
  day: string;
}

/** Повтор — всё то же самое в тот же день, кем бы ни начислено. */
const keyOf = ({ day, house, points, category, reason, studentId }: AwardKey): string =>
  JSON.stringify([day, house, points, category, reason, studentId ?? null]);

export function houseImport(
  houses: IHouseRepository
): ImportSpec<HouseImportColumn, HouseImportData> {
  const awards = new AwardHousePointsUseCase(houses);
  return {
    columns: HOUSE_IMPORT_COLUMNS,
    parse: parseHouseRow,
    checker: async () => {
      let byEmail: Map<string, HouseStudent>;
      try {
        byEmail = new Map((await houses.getStudents()).map((student) => [student.email.toLowerCase(), student]));
      } catch (error) {
        return storageFailure("Failed to get students", error);
      }
      return Result.ok((data: HouseImportData) => {
        if (!data.studentEmail) return { data, errors: [] };
        const student = byEmail.get(data.studentEmail);
        if (!student || student.house !== data.house) {
          return { data, errors: [{ column: HOUSE_IMPORT_COLUMNS.student, code: "student" }] };
        }
        return { data: { ...data, studentId: student.id }, errors: [] };
      });
    },
    keyOf,
    takenKeys: async () => {
      try {
        const stored = await houses.getRecentTransactions(ALL_AWARDS);
        return Result.ok(stored.map((award) => keyOf({ ...award, day: moscowDateKey(award.createdAt) })));
      } catch (error) {
        return storageFailure("Failed to get house awards", error);
      }
    },
    create: ({ house, points, category, reason, studentId, day }, author) => {
      const noon = moscowWallTime(day, "12:00");
      // Сегодня до полудня — не в будущем
      const createdAt = new Date(Math.min(noon.getTime(), Date.now()));
      return awards.execute({ house, points, category, reason, studentId, awardedBy: author, createdAt });
    },
  };
}
