/* Маршруты импорта из Excel: тело запроса — сам файл .xlsx. */
import express, { Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { IMPORT_HAS_ERRORS, SheetImport } from "../../application/import/SheetImport";
import * as sheet from "../../application/import/sheetTable";
import { AppError } from "../../shared/errors/AppError";
import { asyncHandler } from "../middleware/asyncHandler";
import { recordAuditCreated } from "../middleware/auditMiddleware";
import type { AuthenticatedRequest } from "../types";

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const UPLOADS_PER_TEN_MINUTES = 30;

const FILE_ERRORS: Record<string, string> = {
  [sheet.IMPORT_INVALID_FILE]: "The file is not a readable .xlsx spreadsheet",
  [sheet.IMPORT_MISSING_COLUMNS]: "The header row does not match the template",
  [sheet.IMPORT_EMPTY]: "The file has no data rows",
  [sheet.IMPORT_TOO_MANY_ROWS]: `The file has more than ${sheet.MAX_IMPORT_ROWS} rows`,
  [IMPORT_HAS_ERRORS]: "Some rows have errors, nothing was imported",
};

const failure = (error: string): AppError =>
  FILE_ERRORS[error]
    ? new AppError(FILE_ERRORS[error], 400, error)
    : new AppError("Internal server error", 500, "INTERNAL_ERROR");

const fileOf = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));

export interface ImportRoutes<K extends string, Data> {
  importer: SheetImport<K, Data>;
  templateName: string;
  template: () => Promise<Buffer>;
  /** Проверка роли. */
  managers: RequestHandler;
  /** Журнал: предпросмотр ничего не меняет и в него не пишется. */
  audit: RequestHandler[];
}

/** Добавляет `/import/template`, `/import/preview` и `/import`; вход проверяет роутер. */
export function addImportRoutes<K extends string, Data>(
  router: Router,
  { importer, templateName, template, managers, audit }: ImportRoutes<K, Data>
): void {
  const upload: RequestHandler[] = [
    rateLimit({
      windowMs: 10 * 60 * 1000,
      max: UPLOADS_PER_TEN_MINUTES,
      keyGenerator: (req) => (req as AuthenticatedRequest).user?.userId ?? "",
      message: {
        status: "error",
        error: { code: "RATE_LIMIT_EXCEEDED", message: "Too many uploads. Please try again later." },
      },
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => process.env.NODE_ENV === "test",
    }),
    express.raw({ type: [XLSX_TYPE, "application/octet-stream"], limit: sheet.MAX_IMPORT_FILE_BYTES, inflate: false }),
  ];

  router.get(
    "/import/template",
    managers,
    asyncHandler(async (_req: Request, res: Response) => {
      res.attachment(templateName).type(XLSX_TYPE).send(await template());
    })
  );

  router.post(
    "/import/preview",
    managers,
    upload,
    asyncHandler(async (req, res) => {
      const result = await importer.preview(fileOf(req));
      if (result.isFailure) throw failure(result.error!);
      res.json({ status: "success", data: result.value });
    })
  );

  router.post(
    "/import",
    managers,
    audit,
    upload,
    asyncHandler(async (req, res) => {
      const { userId } = (req as AuthenticatedRequest).user!;
      const result = await importer.execute(fileOf(req), userId, (id) => recordAuditCreated(res, id));
      if (result.isFailure) throw failure(result.error!);
      res.status(201).json({ status: "success", data: result.value });
    })
  );
}
