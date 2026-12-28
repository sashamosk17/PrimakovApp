/*
 * Разбор листа в отдельном процессе с пределом памяти и времени. Читатель строит плотный массив
 * строк × колонок, и файл на 1 КБ с одной далёкой ячейкой роняет по памяти весь процесс,
 * в котором идёт разбор; поток (worker_threads) от этого не защищает.
 */
import { spawn } from "child_process";
import type { SheetCell } from "../../domain/spreadsheet/ISpreadsheet";

const MAX_HEAP_MB = 256;
const TIMEOUT_MS = 5_000;
const LIMITS = {
  maxRows: 5000,
  maxColumns: 200,
  /** Длиннее любого поля: превышение всё ещё видно проверке строки. */
  maxCellLength: 6000,
  /** Общая строка пишется в файле один раз, а при передаче копируется в каждую ячейку. */
  maxTotalLength: 2_000_000,
};

// Код процесса — строкой: так он одинаково работает из dist и под ts-jest
const SCRIPT = `
process.once("message", ({ reader, file, limits }) => {
  const { readSheet } = require(reader);
  readSheet(Buffer.from(file)).then((sheet) => {
    if (sheet.length > limits.maxRows || (sheet[0] || []).length > limits.maxColumns) process.exit(1);
    let total = 0;
    const rows = sheet.map((row) => row.map((cell) => {
      if (typeof cell !== "string") return cell;
      const text = cell.slice(0, limits.maxCellLength);
      total += text.length;
      if (total > limits.maxTotalLength) process.exit(1);
      return text;
    }));
    process.send(rows, () => process.exit(0));
  }, () => process.exit(1));
});
`;

function parse(file: Buffer): Promise<SheetCell[][]> {
  return new Promise((resolve, reject) => {
    // Пустое окружение: разбору чужого файла секреты сервера не нужны
    const child = spawn(process.execPath, [`--max-old-space-size=${MAX_HEAP_MB}`, "-e", SCRIPT], {
      env: {},
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      serialization: "advanced",
      timeout: TIMEOUT_MS,
      killSignal: "SIGKILL",
    });
    child.once("message", (rows) => resolve(rows as SheetCell[][]));
    child.once("error", reject);
    // Если ответ уже пришёл, reject ничего не меняет
    child.once("exit", (code, signal) => reject(new Error(`The sheet reader stopped (${signal ?? code})`)));
    child.send({ reader: require.resolve("read-excel-file/node"), file, limits: LIMITS });
  });
}

let queue: Promise<unknown> = Promise.resolve();

/** По одному файлу за раз: предел памяти действует на процесс, а не на все разборы сразу. */
export function readSheetIsolated(file: Buffer): Promise<SheetCell[][]> {
  const run = queue.then(() => parse(file));
  queue = run.catch(() => undefined);
  return run;
}
