import { Router } from "express";
import { DeadlineController } from "../controllers/DeadlineController";
import { CreateDeadlineUseCase } from "../../application/deadline/CreateDeadlineUseCase";
import { GetUserDeadlinesUseCase } from "../../application/deadline/GetUserDeadlinesUseCase";
import { CompleteDeadlineUseCase } from "../../application/deadline/CompleteDeadlineUseCase";
import { ProcessDeadlineNotificationsUseCase } from "../../application/deadline/ProcessDeadlineNotificationsUseCase";
import { DeadlineService } from "../../domain/services/DeadlineService";
import type { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { writeRateLimiter } from "../../infrastructure/config/rateLimiter";
import { validate, validateParams } from "../middleware/validationMiddleware";
import {
  checkAlertsSchema,
  completeDeadlineSchema,
  createDeadlineSchema,
  deadlineIdParamsSchema,
} from "../../domain/validation/deadlineSchemas";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";

export const deadlineRoutes = (
  repository: IDeadlineRepository,
  processDeadlineNotificationsUseCase?: ProcessDeadlineNotificationsUseCase
) => {
  const router = Router();
  const service = new DeadlineService(repository);
  const controller = new DeadlineController(
    new CreateDeadlineUseCase(service),
    new GetUserDeadlinesUseCase(service),
    new CompleteDeadlineUseCase(service),
    repository,
    processDeadlineNotificationsUseCase
  );

  router.get("/", authMiddleware, controller.getDeadlines);
  router.post("/", authMiddleware, writeRateLimiter, validate(createDeadlineSchema), controller.createDeadline);
  router.post(
    "/check-alerts",
    authMiddleware,
    requireRoles("ADMIN", "SUPERADMIN"),
    validate(checkAlertsSchema),
    controller.checkAlerts
  );
  router.patch(
    "/:deadlineId/complete",
    authMiddleware,
    writeRateLimiter,
    validateParams(deadlineIdParamsSchema),
    validate(completeDeadlineSchema),
    controller.completeDeadline
  );

  return router;
};
