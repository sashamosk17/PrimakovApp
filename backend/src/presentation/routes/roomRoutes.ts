import { Router } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { RoomController } from "../controllers/RoomController";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateParams, validateQuery } from "../middleware/validationMiddleware";
import { roomQuerySchema } from "../../domain/validation/campusSchemas";
import { floorParamsSchema } from "../../domain/validation/readParamsSchemas";

/** Без `demoMode` демонстрационные кабинеты скрыты. */
export function roomRoutes(repository: IRoomRepository, options: { demoMode: boolean } = { demoMode: false }): Router {
  const router = Router();
  const controller = new RoomController(repository, options.demoMode);

  // Аудитории не публичны (BE-34): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/", asyncHandler(controller.getAll));
  router.get("/:number", validateQuery(roomQuerySchema), asyncHandler(controller.getByNumber));
  router.get("/building/:building", asyncHandler(controller.getByBuilding));
  router.get(
    "/building/:building/floor/:floor",
    validateParams(floorParamsSchema),
    asyncHandler(controller.getByFloor)
  );

  return router;
}
