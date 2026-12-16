import { Router } from "express";
import { IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { RequestController } from "../controllers/RequestController";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate } from "../middleware/validationMiddleware";
import { createRequestSchema, updateRequestStatusSchema } from "../../domain/validation/requestSchemas";

export function requestRoutes(repository: IRequestRepository, auditRepository?: IAuditRepository): Router {
  const router = Router();
  const controller = new RequestController(repository, auditRepository);
  const managersOnly = requireRoles("STAFF", "ADMIN", "SUPERADMIN");

  router.use(authMiddleware);

  router.post("/", validate(createRequestSchema), controller.create);
  router.get("/", controller.getUserRequests);
  router.get("/assigned", controller.getAssignedRequests);
  // Права (STAFF, администратор или назначенный исполнитель) проверяет use case — нужен сам объект заявки
  router.patch("/:id/status", validate(updateRequestStatusSchema), controller.updateStatus);
  router.get("/active", managersOnly, controller.getActive);
  router.get("/type/:type", managersOnly, controller.getByType);

  return router;
}
