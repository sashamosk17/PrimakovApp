import { Router } from "express";
import { IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { RequestController } from "../controllers/RequestController";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";
import {
  createRequestSchema,
  requestIdParamsSchema,
  requestListQuerySchema,
  updateRequestStatusSchema,
} from "../../domain/validation/requestSchemas";
import { asyncHandler } from "../middleware/asyncHandler";

export function requestRoutes(repository: IRequestRepository, auditRepository?: IAuditRepository): Router {
  const router = Router();
  const controller = new RequestController(repository, auditRepository);
  const managersOnly = requireRoles("STAFF", "ADMIN", "SUPERADMIN");

  router.use(authMiddleware);

  router.post("/", validate(createRequestSchema), asyncHandler(controller.create));
  router.get("/", validateQuery(requestListQuerySchema), asyncHandler(controller.getUserRequests));
  router.get("/assigned", managersOnly, validateQuery(requestListQuerySchema), asyncHandler(controller.getAssignedRequests));
  // Роль — до разбора ввода и поиска заявки: иначе по ответу видно, существует ли она (BE-220)
  router.patch(
    "/:id/status",
    managersOnly,
    validateParams(requestIdParamsSchema),
    validate(updateRequestStatusSchema),
    asyncHandler(controller.updateStatus)
  );
  router.get("/active", managersOnly, asyncHandler(controller.getActive));
  router.get("/type/:type", managersOnly, validateQuery(requestListQuerySchema), asyncHandler(controller.getByType));
  // Доступ проверяет use case: создатель заявки или обработчик, остальным — 404 (BE-131)
  router.get("/:id/comments", validateParams(requestIdParamsSchema), asyncHandler(controller.getComments));

  return router;
}
