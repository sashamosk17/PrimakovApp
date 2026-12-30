import { Router } from "express";
import { GradeController } from "../controllers/GradeController";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { GetStudentGradesUseCase } from "../../application/grades/GetStudentGradesUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { asyncHandler } from "../middleware/asyncHandler";

export function gradeRoutes(
  gradeRepository: IGradeRepository,
  scheduleRepository: IScheduleRepository,
  userRepository: IUserRepository,
  now?: () => Date
): Router {
  const router = Router();
  const controller = new GradeController(
    new GetStudentGradesUseCase(gradeRepository, scheduleRepository, userRepository, now)
  );

  // Require authentication for all grade routes
  router.use(authMiddleware);

  // GET /api/grades/my
  router.get("/my", asyncHandler(controller.getMyGrades));

  return router;
}
