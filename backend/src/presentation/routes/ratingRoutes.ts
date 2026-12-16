import { Router } from "express";
import { RatingController } from "../controllers/RatingController";
import { RateTeacherUseCase } from "../../application/rating/RateTeacherUseCase";
import { GetTeacherRatingsUseCase } from "../../application/rating/GetTeacherRatingsUseCase";
import { RatingService } from "../../domain/services/RatingService";
import { MockRatingRepository } from "../../infrastructure/database/memory/MockRatingRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate } from "../middleware/validationMiddleware";
import { rateTeacherSchema } from "../../domain/validation/ratingSchemas";
import type { IRatingRepository } from "../../domain/repositories/IRatingRepository";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";

export const ratingRoutes = (repository: IRatingRepository | undefined, userRepository: IUserRepository) => {
  const router = Router();
  const service = new RatingService(repository || new MockRatingRepository());
  const controller = new RatingController(
    new RateTeacherUseCase(service, userRepository),
    new GetTeacherRatingsUseCase(service)
  );

  // Тексты отзывов видит только администрация; учителю — после FB-01 (docs/features.md §3.5)
  router.get("/", authMiddleware, requireRoles("ADMIN", "SUPERADMIN"), controller.getRatings);
  router.post("/", authMiddleware, requireRoles("STUDENT"), validate(rateTeacherSchema), controller.rateTeacher);

  return router;
};
