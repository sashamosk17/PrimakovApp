import { NextFunction, Response } from "express";
import { GetFloorPlanUseCase } from "../../application/campus/GetFloorPlanUseCase";
import { GetIndoorGraphUseCase } from "../../application/campus/GetIndoorGraphUseCase";
import { GetIndoorIndexUseCase } from "../../application/campus/GetIndoorIndexUseCase";
import { MapViewer } from "../../application/campus/indoorVisibility";
import { IIndoorMapRepository } from "../../domain/repositories/IIndoorMapRepository";
import { AuthenticatedRequest } from "../types";
import { respondWithError } from "./respondWithError";

export class CampusController {
  constructor(private readonly repository: IIndoorMapRepository, private readonly demoMode: boolean) {}

  getIndex = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const result = await new GetIndoorIndexUseCase(this.repository).execute(this.viewer(req));
    if (result.isFailure) return respondWithError(res, next, result.error);
    return res.json({ status: "success", data: result.value });
  };

  getGraph = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const result = await new GetIndoorGraphUseCase(this.repository).execute(this.viewer(req));
    if (result.isFailure) return respondWithError(res, next, result.error);
    return res.json({ status: "success", data: result.value });
  };

  getFloor = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Параметры проверены floorPlanParamsSchema в campusRoutes
    const { code, level } = req.params;
    const result = await new GetFloorPlanUseCase(this.repository).execute(code, Number(level), this.viewer(req));
    if (result.isFailure) return respondWithError(res, next, result.error);
    if (!result.value) return respondWithError(res, next, "План этажа не найден", 404);
    return res.json({ status: "success", data: result.value });
  };

  /** Роуты стоят за authMiddleware, поэтому req.user определён. */
  private viewer(req: AuthenticatedRequest): MapViewer {
    return { role: req.user!.role, demoMode: this.demoMode };
  }
}
