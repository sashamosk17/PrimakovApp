/* Импорт историй из Excel: тело запроса — сам файл .xlsx. */
import express, { Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import * as sheet from "../../application/import/sheetTable";
import { IMPORT_HAS_ERRORS, ImportStoriesUseCase } from "../../application/story/ImportStoriesUseCase";
import { storyImportTemplate } from "../../application/story/storyImportSheet";
import { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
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

/** `managers` — проверка роли, `audit` — журнал: предпросмотр ничего не меняет и в него не пишется. */
export function addStoryImportRoutes(
  router: Router,
  storyRepository: IStoryRepository,
  spreadsheet: ISpreadsheet,
  managers: RequestHandler,
  audit: RequestHandler[]
): void {
  const useCase = new ImportStoriesUseCase(storyRepository, spreadsheet);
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
      res.attachment("stories-template.xlsx").type(XLSX_TYPE).send(await storyImportTemplate(spreadsheet));
    })
  );

  router.post(
    "/import/preview",
    managers,
    upload,
    asyncHandler(async (req, res) => {
      const result = await useCase.preview(fileOf(req));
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
      const result = await useCase.execute(fileOf(req), userId, (id) => recordAuditCreated(res, id));
      if (result.isFailure) throw failure(result.error!);
      res.status(201).json({ status: "success", data: result.value });
    })
  );
}
