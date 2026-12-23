import * as fs from "fs";
import * as path from "path";
import { parse } from "dotenv";
import { assertCorsConfig } from "../../src/infrastructure/config/cors";

// Шаблон копируют в .env на сервере: с ним CORS-проверка при старте должна проходить.
describe("backend/.env.server.example: ALLOWED_ORIGINS (BE-114)", () => {
    const originalEnv = { ...process.env };
    const template = parse(fs.readFileSync(path.join(__dirname, "../../.env.server.example")));
    const origins = template.ALLOWED_ORIGINS.split(",");

    afterEach(() => {
        process.env = { ...originalEnv };
    });

    it("assertCorsConfig принимает значение из шаблона в production", () => {
        process.env.NODE_ENV = template.NODE_ENV;
        process.env.ALLOWED_ORIGINS = template.ALLOWED_ORIGINS;

        expect(template.NODE_ENV).toBe("production");
        expect(() => assertCorsConfig()).not.toThrow();
    });

    it("содержит только явные внешние адреса в виде origin", () => {
        for (const origin of origins) {
            const url = new URL(origin);
            expect(url.origin).toBe(origin);
            expect(["localhost", "127.0.0.1"]).not.toContain(url.hostname);
        }
    });

    it("содержит адрес админки через nginx: порт входит в origin", () => {
        expect(origins).toContain("https://primakov.ddns.net:9443");
    });
});
