/**
 * BE-65: правила ESLint не должны понижаться до warn — иначе CI пропустит новые нарушения.
 */
type RuleEntry = string | number | [string | number, ...unknown[]];
type ConfigBlock = { rules?: Record<string, RuleEntry> };

describe("eslint.config.js", () => {
  it("has no rule downgraded to warn", () => {
    const blocks: ConfigBlock[] = jest.requireActual("../../eslint.config.js");

    const downgraded = blocks
      .flatMap((block) => Object.entries(block.rules ?? {}))
      .filter(([, entry]) => ["warn", 1].includes(Array.isArray(entry) ? entry[0] : entry))
      .map(([name]) => name);

    expect(downgraded).toEqual([]);
  });
});
