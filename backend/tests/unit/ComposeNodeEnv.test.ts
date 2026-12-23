import * as fs from "fs";
import * as path from "path";

// env_file перекрывает ENV из Dockerfile, а environment перекрывает env_file:
// NODE_ENV из скопированного .env.example не должен включать режим development в контейнере.
describe.each(["docker-compose.yml", "docker-compose.prod.yml"])("backend/%s (BE-113)", (file) => {
    const lines = fs
        .readFileSync(path.join(__dirname, "../..", file), "utf-8")
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("#"));

    /** Строки блока `environment:` сервиса backend. */
    const backendEnvironment = (): string[] => {
        const start = lines.findIndex((l) => /^ {2}backend:\s*$/.test(l));
        expect(start).toBeGreaterThanOrEqual(0);
        const end = lines.findIndex((l, i) => i > start && /^ {2}\S/.test(l));
        const service = lines.slice(start + 1, end === -1 ? undefined : end);
        const envStart = service.findIndex((l) => /^ {4}environment:\s*$/.test(l));
        expect(envStart).toBeGreaterThanOrEqual(0);
        const envEnd = service.findIndex((l, i) => i > envStart && /^ {4}\S/.test(l));
        return service.slice(envStart + 1, envEnd === -1 ? undefined : envEnd);
    };

    it("сервис backend задаёт NODE_ENV: production явно в environment", () => {
        expect(backendEnvironment().map((l) => l.trim())).toContain("NODE_ENV: production");
    });
});
