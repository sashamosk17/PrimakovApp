import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { AuditExportQuery, AuditLogsQuery } from "../../domain/validation/adminQuerySchemas";
import { GetAuditLogsUseCase } from "../../application/admin/GetAuditLogsUseCase";
import { describeFilterAction, AuditLanguage } from "../../application/audit/describeAudit";
import { AUDIT_EXPORT_TOO_LARGE, ExportAuditLogsUseCase } from "../../application/audit/ExportAuditLogsUseCase";
import { AppError } from "../../shared/errors/AppError";
import { XLSX_TYPE } from "../routes/excelImport";
import { describeError } from "../../shared/describeError";

/** Журнал действий: список, значения для фильтров, выгрузка в Excel. */
export class AuditLogController {
  constructor(private readonly auditRepository: IAuditRepository) {}

  list = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Разобрано validateQuery(auditLogsQuerySchema) в роуте
    const query = req.query as unknown as AuditLogsQuery;
    const result = await new GetAuditLogsUseCase(this.auditRepository).execute(query);
    if (result.isFailure) return next(new Error(result.error));
    return res.json({ status: "success", data: result.value });
  };

  filters = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { lang } = req.query as unknown as { lang: AuditLanguage };
    const result = await this.auditRepository.getFilterOptions();
    if (result.isFailure) return next(new Error(result.error));
    const actions = result.value.actions
      .map((code) => ({ code, label: describeFilterAction(code, lang) }))
      .sort((a, b) => a.label.localeCompare(b.label, lang));
    return res.json({ status: "success", data: { actors: result.value.actors, actions } });
  };

  exportXlsx = (spreadsheet: ISpreadsheet) => async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const query = req.query as unknown as AuditExportQuery;
    const result = await new ExportAuditLogsUseCase(this.auditRepository).execute(query);
    if (result.isFailure) {
      return next(
        result.error === AUDIT_EXPORT_TOO_LARGE
          ? new AppError(result.error, 400, "EXPORT_TOO_LARGE")
          : new Error(result.error)
      );
    }

    const file = await spreadsheet.write([result.value.sheet]);
    await this.recordExport(req, query, result.value.rows);
    res.set("Cache-Control", "no-store");
    return res.attachment("activity-log.xlsx").type(XLSX_TYPE).send(file);
  };

  /** Сбой журнала не отменяет выгрузку, поэтому только логируется. */
  private async recordExport(req: AuthenticatedRequest, { lang: _lang, ...filters }: AuditExportQuery, rows: number) {
    const result = await this.auditRepository.record({
      userId: req.user!.userId,
      userEmail: req.user!.email,
      action: "AUDIT_LOG_EXPORTED",
      entity: "SYSTEM",
      // Выгрузка об одном человеке не должна выглядеть как общая
      details: { ...filters, rows },
      ipAddress: req.ip,
    });
    if (result.isFailure) console.error("[AuditLog] Failed to record export:", describeError(result.error));
  }
}
