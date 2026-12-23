import { NextFunction, Request, Response } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { GetAllRoomsUseCase } from "../../application/room/GetAllRoomsUseCase";
import { GetRoomByNumberUseCase } from "../../application/room/GetRoomByNumberUseCase";
import { GetRoomsByBuildingUseCase } from "../../application/room/GetRoomsByBuildingUseCase";
import { GetRoomsByFloorUseCase } from "../../application/room/GetRoomsByFloorUseCase";
import { respondWithError } from "./respondWithError";

export class RoomController {
  constructor(private repository: IRoomRepository) { }

  getAll = async (req: Request, res: Response, next: NextFunction) => {
    const useCase = new GetAllRoomsUseCase(this.repository);
    const result = await useCase.execute();

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByNumber = async (req: Request, res: Response, next: NextFunction) => {
    const { number } = req.params;
    const useCase = new GetRoomByNumberUseCase(this.repository);
    const result = await useCase.execute(number);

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

  getByBuilding = async (req: Request, res: Response, next: NextFunction) => {
    const { building } = req.params;
    const useCase = new GetRoomsByBuildingUseCase(this.repository);
    const result = await useCase.execute(building);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByFloor = async (req: Request, res: Response, next: NextFunction) => {
    const { building, floor } = req.params;
    const useCase = new GetRoomsByFloorUseCase(this.repository);
    // Этаж проверен floorParamsSchema в roomRoutes
    const result = await useCase.execute(building, Number(floor));

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };
}
