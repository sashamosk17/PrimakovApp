import { Router } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { GetRoomScheduleUseCase } from "../../application/room/GetRoomScheduleUseCase";
import { RoomController } from "../controllers/RoomController";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateParams, validateQuery } from "../middleware/validationMiddleware";
import { roomQuerySchema, roomScheduleParamsSchema, roomScheduleQuerySchema } from "../../domain/validation/campusSchemas";
import { floorParamsSchema } from "../../domain/validation/readParamsSchemas";

export interface RoomRoutesOptions {
  /** Без него демонстрационные кабинеты скрыты. */
  demoMode: boolean;
  /** Источники расписания кабинета; без них маршрута `/:id/schedule` нет. */
  schedule?: { scheduleRepository: IScheduleRepository; userRepository: IUserRepository };
}

export function roomRoutes(repository: IRoomRepository, options: RoomRoutesOptions = { demoMode: false }): Router {
  const router = Router();
  const { demoMode, schedule } = options;
  const roomSchedule = schedule && new GetRoomScheduleUseCase(repository, schedule.scheduleRepository, schedule.userRepository);
  const controller = new RoomController(repository, demoMode, roomSchedule);

  // Аудитории не публичны (BE-34): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/", asyncHandler(controller.getAll));
  router.get("/:number", validateQuery(roomQuerySchema), asyncHandler(controller.getByNumber));
  router.get("/building/:building", asyncHandler(controller.getByBuilding));
  if (roomSchedule) {
    router.get("/:id/schedule", validateParams(roomScheduleParamsSchema), validateQuery(roomScheduleQuerySchema), asyncHandler(controller.getSchedule));
  }
  router.get(
    "/building/:building/floor/:floor",
    validateParams(floorParamsSchema),
    asyncHandler(controller.getByFloor)
  );

  return router;
}
