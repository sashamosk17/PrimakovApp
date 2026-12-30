import { Router } from "express";
import { BoardingController, BoardingSettings } from "../controllers/BoardingController";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { NotifyLeaveDecisionUseCase } from "../../application/notification/NotifyLeaveDecisionUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";
import {
  boardingCheckInSchema,
  createLeaveRequestSchema,
  departureExportQuerySchema,
  departureHistoryQuerySchema,
  departureMarkSchema,
  leaveRequestIdParamsSchema,
  leaveRequestsQuerySchema,
  myLeaveRequestsQuerySchema,
  updateLeaveRequestStatusSchema,
} from "../../domain/validation/boardingSchemas";
import { writeRateLimiter } from "../../infrastructure/config/rateLimiter";
import { asyncHandler } from "../middleware/asyncHandler";
import { BoardingDepartureController } from "../controllers/BoardingDepartureController";
import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";

export function boardingRoutes(
  boardingRepository: IBoardingRepository,
  auditRepository?: IAuditRepository,
  settings?: BoardingSettings,
  notifyLeaveDecision?: NotifyLeaveDecisionUseCase,
  spreadsheet?: ISpreadsheet
): Router {
  const router = Router();
  const controller = new BoardingController(boardingRepository, auditRepository, settings, notifyLeaveDecision);
  // Воспитатели и хаус-мастеры (STAFF) ведут пансион наравне с администрацией (BE-24a); учителям он закрыт (BE-83).
  const boardingStaffOnly = requireRoles("STAFF", "ADMIN", "SUPERADMIN");
  // Отметка и заявка — только ученик: иначе сотрудник одобрил бы собственную заявку (BE-78).
  const studentOnly = requireRoles("STUDENT");

  router.use(authMiddleware);

  // POST /api/boarding/check-in — RBAC до валидации
  router.post("/check-in", studentOnly, validate(boardingCheckInSchema), asyncHandler(controller.checkIn));

  // GET /api/boarding/my-status
  router.get("/my-status", asyncHandler(controller.getMyStatus));

  // POST /api/boarding/leave-request
  router.post(
    "/leave-request",
    studentOnly,
    writeRateLimiter,
    validate(createLeaveRequestSchema),
    asyncHandler(controller.createLeaveRequest)
  );

  // GET /api/boarding/my-leave-requests?limit= — только свои заявки (BE-306)
  router.get(
    "/my-leave-requests",
    studentOnly,
    validateQuery(myLeaveRequestsQuerySchema),
    asyncHandler(controller.getMyLeaveRequests)
  );

  // GET /api/boarding/admin/roster — реестр отметок, в т.ч. отсутствующие после отбоя
  router.get("/admin/roster", boardingStaffOnly, asyncHandler(controller.getRoster));

  // GET /api/boarding/admin/leave-requests?status=&days=&limit= — RBAC до валидации
  router.get(
    "/admin/leave-requests",
    boardingStaffOnly,
    validateQuery(leaveRequestsQuerySchema),
    asyncHandler(controller.getLeaveRequests)
  );

  // PATCH /api/boarding/admin/leave-requests/:id/status — RBAC до валидации
  router.patch(
    "/admin/leave-requests/:id/status",
    boardingStaffOnly,
    validateParams(leaveRequestIdParamsSchema),
    validate(updateLeaveRequestStatusSchema),
    asyncHandler(controller.updateLeaveRequestStatus)
  );

  // Отметки «уехал / не уехал» и их история (BE-285). Без writeRateLimiter: вечером отмечают весь пансион подряд
  const departures = new BoardingDepartureController(boardingRepository, auditRepository);
  router.post("/admin/departures", boardingStaffOnly, validate(departureMarkSchema), asyncHandler(departures.mark));
  router.get(
    "/admin/departures",
    boardingStaffOnly,
    validateQuery(departureHistoryQuerySchema),
    asyncHandler(departures.history)
  );
  if (spreadsheet) {
    router.get(
      "/admin/departures/export",
      boardingStaffOnly,
      validateQuery(departureExportQuerySchema),
      asyncHandler(departures.exportXlsx(spreadsheet))
    );
  }

  return router;
}
