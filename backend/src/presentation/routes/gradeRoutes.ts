import { Router } from "express";
import { GradeController } from "../controllers/GradeController";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate } from "../middleware/validationMiddleware";
import { importMeshGradesSchema } from "../../domain/validation/gradeSchemas";
import { asyncHandler } from "../middleware/asyncHandler";

export function gradeRoutes(
  gradeRepository: IGradeRepository,
  userRepository: IUserRepository
): Router {
  const router = Router();
  const controller = new GradeController(gradeRepository, userRepository);

  // Require authentication for all grade routes
  router.use(authMiddleware);

  // GET /api/grades/my
  router.get("/my", asyncHandler(controller.getMyGrades));

  // POST /api/grades/admin/import (Admin only)
  router.post(
    "/admin/import",
    requireRoles("ADMIN", "SUPERADMIN"),
    validate(importMeshGradesSchema),
    asyncHandler(controller.importMeshGrades)
  );

  return router;
}
