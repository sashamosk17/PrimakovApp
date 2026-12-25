/**
 * `npm run indoor` — загрузка планов этажей и списка кабинетов, публикация и откат (docs/campus_indoor.md).
 * Большие пакеты загружаются только здесь: тело запроса API ограничено 1 МБ. Работает из собранного dist:
 *   docker compose exec backend npm run indoor -- import /tmp/plans.json --dry-run
 */
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });

import { ImportIndoorPackageUseCase } from "../application/campus/ImportIndoorPackageUseCase";
import { ImportRoomsUseCase } from "../application/campus/ImportRoomsUseCase";
import { ListMapVersionsUseCase } from "../application/campus/ListMapVersionsUseCase";
import { PublishMapVersionUseCase } from "../application/campus/PublishMapVersionUseCase";
import { RollbackMapVersionUseCase } from "../application/campus/RollbackMapVersionUseCase";
import { isNotUtf8, NOT_UTF8_MESSAGE } from "../domain/services/indoor/roomsFile";
import { IIndoorMapRepository, MapReport, MapVersionStatus } from "../domain/repositories/IIndoorMapRepository";
import { closeDatabasePool, createDatabasePool } from "../infrastructure/config/database";
import { isDemoMode } from "../infrastructure/config/validateEnv";
import { isUuid } from "../shared/utils/isUuid";
import { PostgresIndoorMapRepository } from "../infrastructure/database/postgres/PostgresIndoorMapRepository";
import { describeError, describeMessage } from "../shared/describeError";
import { Result } from "../shared/Result";
import { STORAGE_FAILURE } from "../shared/storageFailure";

const USAGE = `Использование:
  npm run indoor -- import <файл.json> [--dry-run] [--publish]
  npm run indoor -- rooms <файл.csv|json> [--dry-run]
  npm run indoor -- list
  npm run indoor -- publish <id версии>
  npm run indoor -- rollback <id версии> [--allow-reopen]`;

const DRY_RUN = "--dry-run";
const PUBLISH = "--publish";
const ALLOW_REOPEN = "--allow-reopen";
/** Команда → допустимые ключи и нужен ли аргумент. */
const COMMANDS: Record<string, { argument?: "file" | "id"; flags: string[] }> = {
  import: { argument: "file", flags: [DRY_RUN, PUBLISH] },
  rooms: { argument: "file", flags: [DRY_RUN] },
  list: { flags: [] },
  publish: { argument: "id", flags: [] },
  rollback: { argument: "id", flags: [ALLOW_REOPEN] },
};
const STATUS: Record<MapVersionStatus, string> = { draft: "черновик", published: "опубликована", archived: "в архиве" };

export interface IndoorCliIo {
  /** Вызывается, только когда аргументы и файл в порядке. */
  connect: () => Promise<IIndoorMapRepository>;
  demoMode: boolean;
  readFile: (path: string) => string;
  print: (line: string) => void;
}

function formatReport(report: MapReport): string[] {
  const { content, rooms, issues } = report;
  const lines = issues.map((issue) =>
    `${issue.severity === "error" ? "Ошибка" : "Предупреждение"} [${issue.code}]${issue.path ? ` ${issue.path}` : ""}: ${issue.message}`);
  if (!report.ok) return [...lines, `✗ ${report.title}: есть ошибки, ничего не записано`];
  lines.push(
    `Содержимое: корпусов ${content.buildings}, этажей ${content.floors}, помещений ${content.spaces}, кабинетов с номером ${content.rooms}`,
    `Справочник: создано ${rooms.created}, обновлено ${rooms.updated}, отключено ${rooms.deactivated}, отвязано от плана ${rooms.unlinked}`
  );
  if (report.dryRun) return [...lines, `✓ ${report.title}: проверка пройдена, ничего не записано`];
  lines.push(`✓ ${report.title}: версия ${report.versionId} — ${report.status ? STATUS[report.status] : "не сохранена"}`);
  if (report.restoredVersionId !== undefined) {
    lines.push(report.restoredVersionId ? `Снова опубликована версия ${report.restoredVersionId}` : "Прежней версии нет: план снят с публикации");
  } else if (!report.created) {
    lines.push("Содержимое уже было загружено раньше, новая версия не создана");
  }
  return lines;
}

async function listVersions(repository: IIndoorMapRepository): Promise<Result<string[]>> {
  const result = await new ListMapVersionsUseCase(repository).execute();
  if (result.isFailure) return Result.fail(result.error!);
  if (result.value.length === 0) return Result.ok(["Версий нет"]);
  return Result.ok(result.value.map((v) =>
    `${v.id}  ${v.package}  ${STATUS[v.status]}  ${v.createdAt.toISOString()}  ${v.title}${v.isDemo ? " (демо)" : ""}`));
}

type Command = (repository: IIndoorMapRepository) => Promise<Result<MapReport>>;

/** Читает и разбирает файл до подключения к БД. Бросает ошибку с текстом для пользователя. */
function prepareCommand(name: string, argument: string, flags: string[], io: IndoorCliIo): Command {
  const { demoMode } = io;
  const dryRun = flags.includes(DRY_RUN);
  if (name === "publish") return (repository) => new PublishMapVersionUseCase(repository).execute(argument, { demoMode });
  if (name === "rollback") {
    const allowReopen = flags.includes(ALLOW_REOPEN);
    return (repository) => new RollbackMapVersionUseCase(repository).execute(argument, { allowReopen });
  }

  let text: string;
  try {
    text = io.readFile(argument).replace(/^\uFEFF/, "");
  } catch (error) {
    throw new Error(`Не удалось прочитать файл ${argument}: ${describeMessage(error)}`);
  }
  if (isNotUtf8(text)) throw new Error(NOT_UTF8_MESSAGE);
  if (name === "rooms") return (repository) => new ImportRoomsUseCase(repository).execute(text, path.basename(argument), { dryRun, demoMode });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`Файл ${argument} — не корректный JSON`);
  }
  return (repository) => new ImportIndoorPackageUseCase(repository).execute(raw, { publish: flags.includes(PUBLISH), dryRun, demoMode });
}

/** Возвращает код выхода: 0 — успех, 1 — ошибка или отказ. */
export async function runIndoorCli(args: string[], io: IndoorCliIo): Promise<number> {
  const [name = "", ...rest] = args;
  const flags = rest.filter((arg) => arg.startsWith("--"));
  const [argument, ...extra] = rest.filter((arg) => !arg.startsWith("--"));
  const command = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : undefined;
  const valid = command && extra.length === 0 && flags.every((flag) => command.flags.includes(flag)) &&
    (command.argument === undefined ? argument === undefined : argument !== undefined && (command.argument !== "id" || isUuid(argument)));
  if (!valid) {
    io.print(USAGE);
    return 1;
  }

  const fail = (message: string | undefined) => {
    io.print(`✗ ${message === STORAGE_FAILURE ? "Сбой базы данных, ничего не записано" : message}`);
    return 1;
  };
  if (name === "list") {
    const listed = await listVersions(await io.connect());
    if (listed.isFailure) return fail(listed.error);
    listed.value.forEach(io.print);
    return 0;
  }

  let execute: Command;
  try {
    execute = prepareCommand(name, argument, flags, io);
  } catch (error) {
    return fail(describeMessage(error));
  }
  const result = await execute(await io.connect());
  if (result.isFailure) return fail(result.error);
  formatReport(result.value).forEach(io.print);
  return result.value.ok ? 0 : 1;
}

async function main(): Promise<void> {
  try {
    process.exitCode = await runIndoorCli(process.argv.slice(2), {
      connect: async () => new PostgresIndoorMapRepository(await createDatabasePool()),
      demoMode: isDemoMode(),
      readFile: (file) => fs.readFileSync(file, "utf-8"),
      print: (line) => console.log(line),
    });
  } catch (error) {
    console.error("✗ Команда не выполнена:", describeError(error));
    process.exitCode = 1;
  } finally {
    await closeDatabasePool();
  }
}

if (require.main === module) void main();
