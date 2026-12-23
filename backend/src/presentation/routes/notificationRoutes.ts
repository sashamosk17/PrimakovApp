import { Router } from "express";
import { GetNotificationsUseCase } from "../../application/notification/GetNotificationsUseCase";
import { MarkNotificationsReadUseCase } from "../../application/notification/MarkNotificationsReadUseCase";
import { IUserNotificationRepository } from "../../domain/repositories/IUserNotificationRepository";
import { notificationIdParamsSchema, notificationListQuerySchema } from "../../domain/validation/notificationSchemas";
import { writeRateLimiter } from "../../infrastructure/config/rateLimiter";
import { NotificationController } from "../controllers/NotificationController";
import { asyncHandler } from "../middleware/asyncHandler";
import { authMiddleware } from "../middleware/authMiddleware";
import { validateParams, validateQuery } from "../middleware/validationMiddleware";

/** Список уведомлений текущего пользователя, все роли (BE-176). */
export function notificationRoutes(repository: IUserNotificationRepository): Router {
  const router = Router();
  const controller = new NotificationController(
    new GetNotificationsUseCase(repository),
    new MarkNotificationsReadUseCase(repository)
  );

  router.use(authMiddleware);

  router.get("/", validateQuery(notificationListQuerySchema), asyncHandler(controller.list));
  router.patch("/read-all", writeRateLimiter, asyncHandler(controller.markAllRead));
  router.patch(
    "/:notificationId/read",
    writeRateLimiter,
    validateParams(notificationIdParamsSchema),
    asyncHandler(controller.markOneRead)
  );

  return router;
}
