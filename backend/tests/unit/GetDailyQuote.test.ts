/** BE-270: выбор цитаты зависит от пользователя и дня по московскому времени. */
import { randomUUID } from "crypto";
import { GetDailyQuoteUseCase } from "../../src/application/quote/GetDailyQuoteUseCase";
import { MockQuoteRepository } from "../../src/infrastructure/database/memory/MockQuoteRepository";

const USER = "a1000000-0000-4000-8000-000000000001";
const COUNT = 7;
const repo = new MockQuoteRepository(
  Array.from({ length: COUNT }, (_, i) => ({ id: `q${i}`, text: `Цитата ${i}`, textEn: null, author: null, authorEn: null, createdAt: new Date(i) })),
);

const quoteAt = async (moment: string, userId = USER) =>
  (await new GetDailyQuoteUseCase(repo, () => new Date(moment)).execute(userId)).value?.id;

describe("GetDailyQuoteUseCase", () => {
  it("в течение московского дня цитата одна, после полуночи — другая", async () => {
    const morning = await quoteAt("2026-10-05T21:00:00Z"); // 00:00 МСК 6 октября
    expect(await quoteAt("2026-10-06T20:59:59Z")).toBe(morning);
    expect(await quoteAt("2026-10-06T21:00:00Z")).not.toBe(morning);
    expect(await quoteAt("2026-10-05T20:59:59Z")).not.toBe(morning);
  });

  it("не повторяется, пока не показан весь список, в том числе на стыке месяцев", async () => {
    const days = ["28", "29", "30", "31"].map((d) => `2026-12-${d}`).concat(["01", "02", "03"].map((d) => `2027-01-${d}`));
    const shown = await Promise.all(days.map((day) => quoteAt(`${day}T09:00:00Z`)));
    expect(new Set(shown).size).toBe(COUNT);
  });

  it("в один день у учеников цитаты разные, используется весь список", async () => {
    const users = Array.from({ length: 300 }, () => randomUUID());
    const shown = await Promise.all(users.map((id) => quoteAt("2026-10-06T09:00:00Z", id)));
    expect(new Set(shown).size).toBe(COUNT);
  });
});
