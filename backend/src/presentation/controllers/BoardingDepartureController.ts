import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { DepartureExportQuery } from "../../domain/validation/boardingSchemas";
import { departureSheet, MAX_EXPORT_ROWS } from "../../application/boarding/departureSheet";
import { DepartureHistoryQuery, GetDepartureHistoryUseCase } from "../../application/boarding/GetDepartureHistoryUseCase";
import { MarkDepartureUseCase, NOT_A_BOARDING_STUDENT } from "../../application/boarding/MarkDepartureUseCase";
import { recordBoardingAudit } from "../../application/boarding/recordBoardingAudit";
import { AppError } from "../../shared/errors/AppError";
import { respondWithError } from "./respondWithError";
import { XLSX_TYPE } from "../routes/excelImport";

export class BoardingDepartureController {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly auditRepository?: IAuditRepository
  ) {}

  mark = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { studentId, departed } = req.body;
    const result = await new MarkDepartureUseCase(this.boardingRepository, this.auditRepository).execute({
      studentId,
      departed,
      ...this.actor(req),
    });

    if (result.isFailure) {
      return respondWithError(res, next, result.error, result.error === NOT_A_BOARDING_STUDENT ? 404 : 400);
    }
    return res.status(201).json({ status: "success", data: result.value });
  };

  history = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Разобрано validateQuery(departureHistoryQuerySchema) в роуте
    const query = req.query as unknown as DepartureHistoryQuery;
    const result = await new GetDepartureHistoryUseCase(this.boardingRepository).execute(query);

    if (result.isFailure) return next(new Error(result.error));
    return res.json({ status: "success", data: result.value });
  };

  exportXlsx = (spreadsheet: ISpreadsheet) => async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { lang, ...filters } = req.query as unknown as DepartureExportQuery;
    const result = await new GetDepartureHistoryUseCase(this.boardingRepository).execute({
      ...filters,
      limit: MAX_EXPORT_ROWS,
    });

    if (result.isFailure) return next(new Error(result.error));
    // Неполный файл выглядел бы как полный отчёт
    if (result.value.truncated) {
      return next(new AppError("Too many rows, narrow the period", 400, "EXPORT_TOO_LARGE"));
    }

    const { from, to, items } = result.value;
    const file = await spreadsheet.write([departureSheet(items, lang)]);
    await recordBoardingAudit(this.auditRepository, this.actor(req), {
      action: "BOARDING_DEPARTURES_EXPORTED",
      details: { from, to, group: filters.group ?? null, rows: items.length },
    });
    res.set("Cache-Control", "no-store");
    return res.attachment("boarding-departures.xlsx").type(XLSX_TYPE).send(file);
  };

  private actor(req: AuthenticatedRequest) {
    return { actorId: req.user!.userId, actorEmail: req.user!.email, ipAddress: req.ip };
  }
}
