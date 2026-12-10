/**
 * BE-43a: DATE из Postgres (pg отдаёт его как Date на локальную полночь) не должен сдвигаться на день.
 * Перевод в UTC для зоны МСК имитируется подменой toISOString — тест не зависит от зоны машины.
 */
import { formatDateColumn } from "../../src/infrastructure/database/postgres/PostgresUserRepository";

describe("formatDateColumn", () => {
  it("берёт календарную дату из локальных компонентов, а не из UTC", () => {
    const localMidnight = new Date(2009, 2, 1);
    // Так toISOString выглядел бы в зоне UTC+3: локальная полночь — это 21:00 предыдущего дня по UTC.
    jest.spyOn(localMidnight, "toISOString").mockReturnValue("2009-02-28T21:00:00.000Z");

    expect(formatDateColumn(localMidnight)).toBe("2009-03-01");
  });

  it("дополняет месяц и день нулями", () => {
    expect(formatDateColumn(new Date(2010, 0, 5))).toBe("2010-01-05");
  });

  it("строку возвращает как есть, пустое значение — как undefined", () => {
    expect(formatDateColumn("2009-03-01")).toBe("2009-03-01");
    expect(formatDateColumn(null)).toBeUndefined();
    expect(formatDateColumn(undefined)).toBeUndefined();
  });
});
