import { Router } from "express";
import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { RoomController } from "../controllers/RoomController";
import { authMiddleware } from "../middleware/authMiddleware";

export function roomRoutes(repository: IRoomRepository): Router {
  const router = Router();
  const controller = new RoomController(repository);

  // Аудитории не публичны (BE-34): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/", controller.getAll);
  router.get("/:number", controller.getByNumber);
  router.get("/building/:building", controller.getByBuilding);
  router.get("/building/:building/floor/:floor", controller.getByFloor);

  return router;
}
