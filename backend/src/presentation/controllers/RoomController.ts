import { NextFunction, Response } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { GetAllRoomsUseCase } from "../../application/room/GetAllRoomsUseCase";
import { GetRoomByNumberUseCase } from "../../application/room/GetRoomByNumberUseCase";
import { GetRoomsByBuildingUseCase } from "../../application/room/GetRoomsByBuildingUseCase";
import { GetRoomsByFloorUseCase } from "../../application/room/GetRoomsByFloorUseCase";
import { GetRoomScheduleUseCase, ROOM_NOT_FOUND, RoomSchedule } from "../../application/room/GetRoomScheduleUseCase";
import { isUuid } from "../../shared/utils/isUuid";
import { MapViewer } from "../../application/campus/indoorVisibility";
import { AuthenticatedRequest } from "../types";
import { respondWithError } from "./respondWithError";

export class RoomController {
  constructor(
    private repository: IRoomRepository,
    private readonly demoMode: boolean,
    private readonly roomSchedule?: GetRoomScheduleUseCase
  ) { }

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

  getSchedule = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { from, to } = req.query as { from: string; to: string }; // Проверены roomScheduleQuerySchema в roomRoutes
    const result = await this.roomSchedule!.execute(req.params.id, from, to, { ...this.viewer(req), userId: req.user!.userId });
    if (result.isFailure) {
      return respondWithError(res, next, result.error, result.error === ROOM_NOT_FOUND ? 404 : 400);
    }
    return res.json({ status: "success", data: serializeRoomSchedule(result.value) });
  };
}

const UNASSIGNED_GROUP = "__unassigned__";

/** ДЗ, комментарий к замене и id учителя здесь не нужны, поэтому не отдаются никому. */
function serializeRoomSchedule({ roomId, scope, days }: RoomSchedule) {
  return {
    roomId,
    scope,
    days: days.map(({ date, hasSchedule, lessons }) => ({
      date,
      hasSchedule,
      lessons: lessons.map(({ groupId, lesson }) => ({
        id: lesson.id,
        subject: lesson.subject,
        startTime: lesson.timeSlot.startTime,
        endTime: lesson.timeSlot.endTime,
        teacherName: lesson.teacherName,
        // У старых строк вместо класса — id ученика или метка «без класса» (миграция 031)
        ...(scope === "all" && !isUuid(groupId) && groupId !== UNASSIGNED_GROUP && { groupName: groupId }),
      })),
    })),
  };
}
