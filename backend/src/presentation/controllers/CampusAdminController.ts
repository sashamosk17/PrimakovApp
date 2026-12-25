import { NextFunction, Response } from "express";
import { ImportIndoorPackageUseCase } from "../../application/campus/ImportIndoorPackageUseCase";
import { ListMapVersionsUseCase } from "../../application/campus/ListMapVersionsUseCase";
import { PublishMapVersionUseCase } from "../../application/campus/PublishMapVersionUseCase";
import { RollbackMapVersionUseCase } from "../../application/campus/RollbackMapVersionUseCase";
import { IIndoorMapRepository, MAP_VERSION_NOT_FOUND, MapReport } from "../../domain/repositories/IIndoorMapRepository";
import { Result } from "../../shared/Result";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { AuthenticatedRequest } from "../types";
import { respondWithError } from "./respondWithError";

export class CampusAdminController {
  constructor(private readonly repository: IIndoorMapRepository, private readonly demoMode: boolean) {}

  listVersions = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const result = await new ListMapVersionsUseCase(this.repository).execute();
    if (result.isFailure) return respondWithError(res, next, result.error);
    return res.json({ status: "success", data: result.value });
  };

  /** Пакет проверяет use case: отчёт содержит код и путь каждой ошибки. Пробный запуск отвечает отчётом и при ошибках. */
  importPackage = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const dryRun = req.query.dryRun === "true";
    const result = await new ImportIndoorPackageUseCase(this.repository).execute(req.body, { publish: false, dryRun, demoMode: this.demoMode });
    if (result.isFailure) return respondWithError(res, next, result.error);
    const report = result.value;
    if (report.versionId) setAuditEntityId(res, report.versionId);
    if (!report.ok && !dryRun) return rejectReport(res, 400, report);
    return res.status(report.created ? 201 : 200).json({ status: "success", data: report });
  };

  publish = async (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
    respondWithReport(res, next, await new PublishMapVersionUseCase(this.repository).execute(req.params.id, { demoMode: this.demoMode }));

  rollback = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const allowReopen = req.query.allowReopen === "true";
    return respondWithReport(res, next, await new RollbackMapVersionUseCase(this.repository).execute(req.params.id, { allowReopen }));
  };
}

function rejectReport(res: Response, status: number, report: MapReport) {
  return res.status(status).json({
    status: "error",
    error: { code: "MAP_REJECTED", message: "Планы не приняты: есть ошибки", details: report.issues },
  });
}

function respondWithReport(res: Response, next: NextFunction, result: Result<MapReport>) {
  if (result.isFailure) return respondWithError(res, next, result.error, result.error === MAP_VERSION_NOT_FOUND ? 404 : 409);
  if (!result.value.ok) return rejectReport(res, 409, result.value);
  return res.json({ status: "success", data: result.value });
}
