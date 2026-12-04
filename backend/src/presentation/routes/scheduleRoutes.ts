import { Router } from "express";
import { ScheduleController } from "../controllers/ScheduleController";
import { GetScheduleUseCase } from "../../application/schedule/GetScheduleUseCase";
import { GetScheduleByDateUseCase } from "../../application/schedule/GetScheduleByDateUseCase";
import { GetScheduleByUserIdUseCase } from "../../application/schedule/GetScheduleByUserIdUseCase";
import { ScheduleAccessPolicy } from "../../application/schedule/scheduleAccessPolicy";
import { ScheduleService } from "../../domain/services/ScheduleService";
import type { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";

export const scheduleRoutes = (repository: IScheduleRepository, userRepository: IUserRepository) => {
  const router = Router();
  const service = new ScheduleService(repository);
  const accessPolicy = new ScheduleAccessPolicy(userRepository);
  const controller = new ScheduleController(
    new GetScheduleUseCase(service),
    new GetScheduleByDateUseCase(service),
    new GetScheduleByUserIdUseCase(service, accessPolicy),
    userRepository
  );

  // Любой маршрут расписания — только для авторизованных; доступ к персональному решает use case (VIS-01)
  router.use(authMiddleware);
  router.get("/user/:userId/:date", controller.getScheduleByUserId);
  // Групповые маршруты: в схеме нет строк «класса», поиск по классу вернул бы персональное расписание
  // какого-то ученика — поэтому только учителя и администрация (до приведения схемы, задача E)
  const staffOnly = requireRoles("TEACHER", "ADMIN", "SUPERADMIN");
  router.get("/:groupId", staffOnly, controller.getSchedule);
  router.get("/:groupId/:date", staffOnly, controller.getScheduleByDate);

  return router;
};
