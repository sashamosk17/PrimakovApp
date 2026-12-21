import { Router } from "express";
import { ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { CanteenController } from "../controllers/CanteenController";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";
import { validateParams } from "../middleware/validationMiddleware";
import { dateParamsSchema } from "../../domain/validation/readParamsSchemas";

export function canteenRoutes(repository: ICanteenMenuRepository): Router {
  const router = Router();
  const controller = new CanteenController(repository);

  // Меню не публично (BE-34): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/menu/today", asyncHandler(controller.getTodaysMenu));
  router.get("/menu/:date", validateParams(dateParamsSchema), asyncHandler(controller.getMenuByDate));
  router.get("/menu/:date/:mealType", validateParams(dateParamsSchema), asyncHandler(controller.getMenuByDateAndMealType));

  return router;
}
