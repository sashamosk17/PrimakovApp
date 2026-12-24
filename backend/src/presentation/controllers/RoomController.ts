import { NextFunction, Response } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { GetAllRoomsUseCase } from "../../application/room/GetAllRoomsUseCase";
import { GetRoomByNumberUseCase } from "../../application/room/GetRoomByNumberUseCase";
import { GetRoomsByBuildingUseCase } from "../../application/room/GetRoomsByBuildingUseCase";
import { GetRoomsByFloorUseCase } from "../../application/room/GetRoomsByFloorUseCase";
import { MapViewer } from "../../application/campus/indoorVisibility";
import { AuthenticatedRequest } from "../types";
import { respondWithError } from "./respondWithError";

export class RoomController {
  constructor(private repository: IRoomRepository, private readonly demoMode: boolean) { }

  /** Роуты стоят за authMiddleware, поэтому req.user определён. */
  private viewer(req: AuthenticatedRequest): MapViewer {
    return { role: req.user!.role, demoMode: this.demoMode };
  }

  getAll = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const useCase = new GetAllRoomsUseCase(this.repository);
    const result = await useCase.execute(this.viewer(req));

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByNumber = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { number } = req.params;
    const useCase = new GetRoomByNumberUseCase(this.repository);
    const result = await useCase.execute(number, this.viewer(req), req.query.building as string | undefined);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    if (!result.value) {
      return res.status(404).json({
        status: "error",
        error: { message: "Room not found" },
      });
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByBuilding = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { building } = req.params;
    const useCase = new GetRoomsByBuildingUseCase(this.repository);
    const result = await useCase.execute(building, this.viewer(req));

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByFloor = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { building, floor } = req.params;
    const useCase = new GetRoomsByFloorUseCase(this.repository);
    // Этаж проверен floorParamsSchema в roomRoutes
    const result = await useCase.execute(building, Number(floor), this.viewer(req));

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };
}
