import * as fs from "fs";
import * as path from "path";

// Без max-size драйвер json-file пишет логи контейнера без предела и со временем занимает весь диск.
describe("backend/docker-compose.prod.yml: ротация логов (BE-39)", () => {
    const text = fs.readFileSync(path.join(__dirname, "../../docker-compose.prod.yml"), "utf-8").replace(/\r\n/g, "\n");

    /** Текст каждого сервиса из блока `services:`. */
    const services = (): Array<[string, string]> => {
        const block = text.split(/^services:\n/m)[1].split(/^\S/m)[0];
        const parts = block.split(/^ {2}([\w-]+):\n/m).slice(1);
        return parts.flatMap((name, i): Array<[string, string]> => (i % 2 === 0 ? [[name, parts[i + 1]]] : []));
    };

    it("общая настройка ограничивает размер и число файлов", () => {
        const [, shared] = text.match(/^x-logging: &logging\n((?: +.*\n)+)/m) ?? [];
        expect(shared).toMatch(/^ {2}driver: json-file$/m);
        expect(shared).toMatch(/^ {4}max-size: "\d+m"$/m);
        expect(shared).toMatch(/^ {4}max-file: "\d+"$/m);
    });

    it("настройку использует каждый сервис", () => {
        expect(services().map(([name]) => name)).toEqual(["postgres", "backend", "nginx", "certbot"]);
        const withoutRotation = services().filter(([, body]) => !/^ {4}logging: \*logging$/m.test(body));
        expect(withoutRotation.map(([name]) => name)).toEqual([]);
    });
});
