import { isExpired } from "../../src/domain/entities/Announcement";

/** Последний день показа — весь, по московскому времени (BE-275). */
describe("isExpired", () => {
  it.each([
    ["2026-12-30T20:59:59Z", false],
    ["2026-12-30T21:00:00Z", true],
  ])("до 30 декабря включительно: %s → %s", (now, expected) => {
    expect(isExpired({ expiresOn: "2026-12-30" }, new Date(now))).toBe(expected);
  });

  it("без срока не истекает", () => {
    expect(isExpired({}, new Date("2999-01-01T00:00:00Z"))).toBe(false);
  });
});
