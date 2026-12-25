import { Router } from "express";
import { IIndoorMapRepository } from "../../domain/repositories/IIndoorMapRepository";
import { floorPlanParamsSchema } from "../../domain/validation/campusSchemas";
import { CampusController } from "../controllers/CampusController";
import { asyncHandler } from "../middleware/asyncHandler";
import { authMiddleware } from "../middleware/authMiddleware";
import { validateParams } from "../middleware/validationMiddleware";

/** Планы этажей: читает любой вошедший, служебное и демонстрационное отсекают use cases. */
export function campusRoutes(repository: IIndoorMapRepository, options: { demoMode: boolean }): Router {
  const router = Router();
  const controller = new CampusController(repository, options.demoMode);

  router.use(authMiddleware);
  router.get("/indoor", asyncHandler(controller.getIndex));
  router.get("/indoor/graph", asyncHandler(controller.getGraph));
  router.get("/indoor/buildings/:code/floors/:level", validateParams(floorPlanParamsSchema), asyncHandler(controller.getFloor));

  return router;
}
