import * as fs from "fs";
import * as path from "path";

const dockerfile = fs.readFileSync(path.join(__dirname, "../../Dockerfile"), "utf-8");

/** Инструкции последней стадии сборки (той, что попадает в production-образ). */
const finalStageInstructions = (): string[] => {
    const lines = dockerfile
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("#"));
    const lastFrom = lines.map((l) => /^FROM\s/i.test(l)).lastIndexOf(true);
    return lines.slice(lastFrom);
};

describe("backend/Dockerfile (BE-38)", () => {
    it("последняя стадия — production", () => {
        expect(finalStageInstructions()[0]).toMatch(/AS production$/i);
    });

    it("production-стадия запускает процесс не от root (USER node перед CMD)", () => {
        const stage = finalStageInstructions();
        const userIndex = stage.map((l) => /^USER\s/i.test(l)).lastIndexOf(true);
        const cmdIndex = stage.findIndex((l) => /^CMD\s/i.test(l));

        expect(userIndex).toBeGreaterThanOrEqual(0);
        expect(stage[userIndex]).toMatch(/^USER\s+node$/i);
        expect(cmdIndex).toBeGreaterThan(userIndex);
    });
});
