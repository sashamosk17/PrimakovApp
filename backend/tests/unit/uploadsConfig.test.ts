/** BE-268: адрес для ссылок на файлы — только https из окружения. */
import { parsePublicBaseUrl } from "../../src/infrastructure/config/uploads";

describe("parsePublicBaseUrl", () => {
  it.each([
    ["https://school.test", "https://school.test"],
    ["https://school.test:9443/", "https://school.test:9443"],
    ["  https://school.test/api-root/ ", "https://school.test/api-root"],
  ])("%s → %s", (raw, expected) => {
    expect(parsePublicBaseUrl(raw)).toBe(expected);
  });

  it.each([undefined, "", "  "])("не задан (%p) → undefined", (raw) => {
    expect(parsePublicBaseUrl(raw)).toBeUndefined();
  });

  it.each(["http://school.test", "school.test", "https://u:p@school.test", "https://school.test?a=1", "https://school.test#x"])(
    "%s → null",
    (raw) => {
      expect(parsePublicBaseUrl(raw)).toBeNull();
    }
  );
});
