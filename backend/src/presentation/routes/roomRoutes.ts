import { Router } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { RoomController } from "../controllers/RoomController";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";

export function roomRoutes(repository: IRoomRepository): Router {
  const router = Router();
  const controller = new RoomController(repository);

  // Аудитории не публичны (BE-34): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/", asyncHandler(controller.getAll));
  router.get("/:number", asyncHandler(controller.getByNumber));
  router.get("/building/:building", asyncHandler(controller.getByBuilding));
  router.get("/building/:building/floor/:floor", asyncHandler(controller.getByFloor));

  return router;
}
