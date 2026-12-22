import * as fs from "fs";
import * as path from "path";

// Порт без адреса docker публикует и на [::]. IPv6-клиенты идут через userland-proxy и видны
// как шлюз сети (172.30.0.1), поэтому делят один бакет rate limit и один IP в аудите.
describe("backend/docker-compose.prod.yml (BE-177)", () => {
    const lines = fs
        .readFileSync(path.join(__dirname, "../../docker-compose.prod.yml"), "utf-8")
        .split(/\r?\n/)
        .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));

    /** Записи всех блоков `ports:` без кавычек. */
    const publishedPorts = (): string[] => {
        const ports: string[] = [];
        let inPorts = false;
        for (const line of lines) {
            if (/^ {0,4}[^\s-]/.test(line)) {
                inPorts = /^ {4}ports:\s*$/.test(line);
            } else if (inPorts) {
                ports.push(line.trim().replace(/^-\s*/, "").replace(/["']/g, ""));
            }
        }
        return ports;
    };

    it("каждый ports записан блочным списком, который разбирает тест", () => {
        const unsupported = lines.filter((line) => /\bports["']?\s*:/.test(line) && !/^ {4}ports:\s*$/.test(line));
        expect(unsupported).toEqual([]);
    });

    it("публикует порты postgres, backend и nginx", () => {
        expect(publishedPorts().map((port) => port.split(":").pop())).toEqual(["5432", "3000", "80", "443"]);
    });

    it("каждый порт привязан к IPv4-адресу", () => {
        const withoutIpv4 = publishedPorts().filter((port) => !/^\d{1,3}(\.\d{1,3}){3}:/.test(port));
        expect(withoutIpv4).toEqual([]);
    });
});
