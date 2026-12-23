/** BE-207: `T24:00` — ошибка ввода, а не полночь следующего дня. */
import { createLeaveRequestSchema } from "../../src/domain/validation/boardingSchemas";
import { parseSchoolMoment } from "../../src/shared/utils/moscowTime";

describe("parseSchoolMoment", () => {
  it.each(["2026-02-28T24:00", "2026-02-28T24:00:00", "2026-02-28T24:00:00.000Z", "2026-02-28T24:00+03:00", "2026-02-28T25:00"])(
    "час больше 23 отклоняется: %s",
    (value) => expect(parseSchoolMoment(value)).toBeUndefined()
  );

  it.each([
    ["2026-02-28T23:59", "2026-02-28T20:59:00.000Z"],
    ["2026-02-28T00:00", "2026-02-27T21:00:00.000Z"],
    ["2026-02-28T19:30Z", "2026-02-28T19:30:00.000Z"],
    ["2026-02-28", "2026-02-27T21:00:00.000Z"],
  ])("допустимое время разбирается: %s", (value, expected) => {
    expect(parseSchoolMoment(value)?.toISOString()).toBe(expected);
  });

  it("заявка на выезд с 24:00 не проходит схему", () => {
    const body = { departureDate: "2026-02-27T18:00", returnDate: "2026-02-28T24:00", transportType: "PARENTS" };

    expect(createLeaveRequestSchema.safeParse(body).success).toBe(false);
  });
});
