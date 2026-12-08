import { addDays, moscowDate } from "../../src/infrastructure/database/demo/demoDates";

describe("даты демо-данных", () => {
  it("берёт день по Москве, а не по часовому поясу сервера", () => {
    expect(moscowDate(new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
    expect(moscowDate(new Date("2026-12-31T20:59:00Z"))).toBe("2026-12-31");
  });

  it("прибавляет дни через границу месяца и года", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});
