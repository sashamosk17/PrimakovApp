import { Router } from "express";
import { GradeController } from "../controllers/GradeController";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";

export function gradeRoutes(gradeRepository: IGradeRepository): Router {
  const router = Router();
  const controller = new GradeController(gradeRepository);

  // Require authentication for all grade routes
  router.use(authMiddleware);

  // GET /api/grades/my
  router.get("/my", asyncHandler(controller.getMyGrades));

  return router;
}
