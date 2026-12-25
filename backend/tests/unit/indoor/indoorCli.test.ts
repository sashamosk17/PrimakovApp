import { runIndoorCli } from "../../../src/cli/indoor";
import { MockIndoorMapRepository } from "../../../src/infrastructure/database/memory/MockIndoorMapRepository";
import { Result } from "../../../src/shared/Result";
import { approvedPackage, indoorPackage, spaceOf } from "../../fixtures/indoorPackage";

function createCli(files: Record<string, string> = {}, demoMode = false) {
  const repository = new MockIndoorMapRepository();
  const connect = jest.fn(async () => repository);
  const run = async (...args: string[]) => {
    const lines: string[] = [];
    const code = await runIndoorCli(args, {
      connect, demoMode, print: (line) => lines.push(line),
      readFile: (path) => { if (!(path in files)) throw new Error("ENOENT"); return files[path]; },
    });
    return { code, output: lines.join("\n") };
  };
  return { repository, connect, run };
}

describe("npm run indoor", () => {
  const plan = { "plan.json": `\uFEFF${JSON.stringify(approvedPackage())}` };

  it.each([[], ["import"], ["удалить"], ["import", "plan.json", "--force"], ["publish", "не-uuid"], ["import", "plan.json", "--dry-run", "--publish", "x"], ["list", "--publish"], ["rooms", "plan.json", "--publish"]].map((args) => [args]))(
    "неверные аргументы %j: подсказка, код 1, без подключения к БД", async (args) => {
      const { run, connect } = createCli(plan);
      const { code, output } = await run(...args);
      expect(code).toBe(1);
      expect(output).toContain("npm run indoor -- import");
      expect(connect).not.toHaveBeenCalled();
    });

  it.each([["нет файла", "none.json", "Не удалось прочитать"], ["битый JSON", "bad.json", "не корректный JSON"]])("%s: код 1", async (_name, file, message) => {
    const { run, connect } = createCli({ "bad.json": "{" });
    const { code, output } = await run("import", file);
    expect(code).toBe(1);
    expect(output).toContain(message);
    expect(connect).not.toHaveBeenCalled();
  });

  it("импорт: пробный запуск, черновик, публикация, список, откат", async () => {
    const { run, repository } = createCli(plan);

    const dry = await run("import", "plan.json", "--dry-run");
    expect(dry.code).toBe(0);
    expect(dry.output).toContain("ничего не записано");
    expect((await repository.listVersions()).value).toEqual([]);

    expect((await run("import", "plan.json")).output).toMatch(/черновик/i);
    const [{ id }] = (await repository.listVersions()).value;
    expect((await run("publish", id)).output).toContain("опубликована");
    expect((await run("list")).output).toMatch(new RegExp(`${id}.*main.*опубликована`));
    expect((await run("rollback", id)).code).toBe(0);
    const again = await run("rollback", id);
    expect(again.code).toBe(1);
    expect(again.output).toContain("Откатить можно только опубликованную версию");
  });

  it("откат, открывающий служебный кабинет, требует --allow-reopen", async () => {
    const closing = approvedPackage();
    spaceOf(closing, "n-101").access = "staff";
    const { run, repository } = createCli({ ...plan, "closing.json": JSON.stringify(closing) });
    await run("import", "plan.json", "--publish");
    await run("import", "closing.json", "--publish");
    const id = (await repository.listVersions()).value.find((v) => v.status === "published")!.id;

    expect(await run("rollback", id)).toEqual({ code: 1, output: expect.stringContaining("room_access_reopened") });
    expect(await run("rollback", id, "--allow-reopen")).toEqual({ code: 0, output: expect.stringContaining("room_access_reopened") });
  });

  it.each([["import", "plan.json"], ["rooms", "rooms.csv"]])("%s: файл не в UTF-8 — код 1, без подключения к БД", async (command, file) => {
    // «Физика» в Windows-1251, прочитанная как UTF-8 — так это делает команда
    const text = Buffer.concat([Buffer.from("building,number,floor,name_ru\nB,101,1,"), Buffer.from([0xd4, 0xe8, 0xe7, 0xe8, 0xea, 0xe0])]).toString("utf-8");
    const { run, connect } = createCli({ [file]: text });

    expect(await run(command, file)).toEqual({ code: 1, output: expect.stringContaining("UTF-8") });
    expect(connect).not.toHaveBeenCalled();
  });

  it("отказ: код 1 и каждая ошибка с кодом и путём", async () => {
    const { run } = createCli({ "demo.json": JSON.stringify(indoorPackage()), "wrong.json": '{"format":"x"}' });
    expect(await run("import", "demo.json", "--publish")).toEqual({ code: 1, output: expect.stringContaining("demo_mode") });
    expect(await run("import", "wrong.json", "--dry-run")).toEqual({ code: 1, output: expect.stringMatching(/Ошибка \[schema\] format: /) });
  });

  it("сбой БД: код 1", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { run, repository } = createCli(plan);
    jest.spyOn(repository, "importVersion").mockResolvedValue(Result.fail("x"));
    expect((await run("import", "plan.json")).code).toBe(1);
    jest.restoreAllMocks();
  });
});
