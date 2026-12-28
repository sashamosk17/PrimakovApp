import { NextFunction, Request, Response } from "express";
import { ManageCanteenWeeksUseCase } from "../../application/canteen/ManageCanteenWeeksUseCase";
import { ManageMenuPresetsUseCase, PRESET_NOT_FOUND } from "../../application/canteen/ManageMenuPresetsUseCase";
import { PRESET_NAME_TAKEN } from "../../domain/repositories/ICanteenPlanRepository";
import { Result } from "../../shared/Result";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { respondWithError } from "./respondWithError";

const STATUSES: Record<string, number> = { [PRESET_NOT_FOUND]: 404, [PRESET_NAME_TAKEN]: 409 };

/** Готовые меню и календарь недель столовой (BE-291, BE-292). */
export class CanteenPlanController {
  constructor(
    private readonly presets: ManageMenuPresetsUseCase,
    private readonly weeks: ManageCanteenWeeksUseCase
  ) {}

  listPresets = (_req: Request, res: Response, next: NextFunction) => this.respond(res, next, () => this.presets.list());

  createPreset = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, async () => {
      const result = await this.presets.create(req.body);
      if (result.isSuccess) {
        setAuditEntityId(res, result.value.id);
        res.status(201);
      }
      return result;
    });

  updatePreset = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.presets.update(req.params.id, req.body));

  removePreset = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.presets.remove(req.params.id));

  listWeeks = (req: Request, res: Response, next: NextFunction) => {
    // Проверено canteenWeeksQuerySchema
    const { from, count } = req.query as unknown as { from: string; count: number };
    return this.respond(res, next, () => this.weeks.list(from, count));
  };

  saveWeek = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.weeks.save(req.params.weekStart, req.body.items));

  assign = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.weeks.assign(req.body));

  private async respond<T>(res: Response, next: NextFunction, action: () => Promise<Result<T>>) {
    try {
      const result = await action();
      if (result.isFailure) return respondWithError(res, next, result.error, STATUSES[result.error!] ?? 400);
      return res.json({ status: "success", data: result.value ?? {} });
    } catch (error) {
      return next(error);
    }
  }
}
