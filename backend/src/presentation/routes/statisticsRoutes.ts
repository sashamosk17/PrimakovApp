import { Response, Router } from "express";
import { StatisticsUseCase } from "../../application/statistics/StatisticsUseCase";
import type { StatisticsLanguage } from "../../application/statistics/statisticsSheets";
import type { IStatisticsRepository, StatisticsFilter } from "../../domain/repositories/IStatisticsRepository";
import type { IPdfReport } from "../../domain/report/IPdfReport";
import type { ISpreadsheet, SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { statisticsExportQuerySchema, statisticsQuerySchema } from "../../domain/validation/statisticsSchemas";
import { Result } from "../../shared/Result";
import { asyncHandler } from "../middleware/asyncHandler";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validateQuery } from "../middleware/validationMiddleware";
import { XLSX_TYPE } from "./excelImport";

type ExportQuery = StatisticsFilter & { lang: StatisticsLanguage; format: "xlsx" | "pdf" };

/** Чем записывать выгрузку. */
export interface StatisticsWriters {
  spreadsheet: ISpreadsheet;
  pdfReport: IPdfReport;
}

/** Все неудачи здесь — сбой хранилища: ответ 500 через errorHandlerMiddleware. */
function unwrap<T>(result: Result<T>): T {
  if (result.isFailure) throw new Error(result.error);
  return result.value;
}

async function sendFile(res: Response, writers: StatisticsWriters, format: ExportQuery["format"], sheets: Result<SheetToWrite[]>, name: string) {
  const isPdf = format === "pdf";
  const file = await (isPdf ? writers.pdfReport : writers.spreadsheet).write(unwrap(sheets));
  res.attachment(`${name}.${format}`).type(isPdf ? "application/pdf" : XLSX_TYPE).send(file);
}

/** `/api/statistics/teaching`: только уроки учителя из токена. */
export function statisticsRoutes(repository: IStatisticsRepository, writers: StatisticsWriters): Router {
  const router = Router();
  const statistics = new StatisticsUseCase(repository);
  router.use(authMiddleware, requireRoles("TEACHER"));
  router.get("/teaching", validateQuery(statisticsQuerySchema), asyncHandler(async (req, res) => {
    const filter = req.query as unknown as StatisticsFilter;
    res.json({ status: "success", data: unwrap(await statistics.forTeacher(req.user!.userId, filter)) });
  }));
  router.get("/teaching/export", validateQuery(statisticsExportQuerySchema), asyncHandler(async (req, res) => {
    const { lang, format, ...filter } = req.query as unknown as ExportQuery;
    await sendFile(res, writers, format, await statistics.exportTeacher(req.user!.userId, filter, lang), "my-lessons");
  }));
  return router;
}

/** `/statistics` роутера /admin. Подключать после проверки роли ADMIN и SUPERADMIN. */
export function addStatisticsAdminRoutes(router: Router, repository: IStatisticsRepository, writers: StatisticsWriters): void {
  const statistics = new StatisticsUseCase(repository);
  router.get("/statistics", validateQuery(statisticsQuerySchema), asyncHandler(async (req, res) => {
    res.json({ status: "success", data: unwrap(await statistics.forSchool(req.query as unknown as StatisticsFilter)) });
  }));
  router.get("/statistics/export", validateQuery(statisticsExportQuerySchema), asyncHandler(async (req, res) => {
    const { lang, format, ...filter } = req.query as unknown as ExportQuery;
    await sendFile(res, writers, format, await statistics.exportSchool(filter, lang), "school-statistics");
  }));
}
