import { Router } from "express";
import { HouseController } from "../controllers/HouseController";
import { IHouseRepository } from "../../domain/repositories/IHouseRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate } from "../middleware/validationMiddleware";
import { awardHousePointsSchema } from "../../domain/validation/houseSchemas";
import { asyncHandler } from "../middleware/asyncHandler";

export function houseRoutes(houseRepository: IHouseRepository): Router {
  const router = Router();
  const controller = new HouseController(houseRepository);

  router.use(authMiddleware);

  // GET /api/houses/standings
  router.get("/standings", asyncHandler(controller.getStandings));

  // POST /api/houses/award (STAFF — хаус-мастеры, BE-24d; учителя и администраторы)
  router.post(
    "/award",
    requireRoles("STAFF", "TEACHER", "ADMIN", "SUPERADMIN"),
    // RBAC до валидации: ученик не узнаёт формат тела по ответу 400.
    validate(awardHousePointsSchema),
    asyncHandler(controller.awardPoints)
  );

  return router;
}
