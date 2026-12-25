import { Router } from "express";
import { ScheduleController } from "../controllers/ScheduleController";
import { GetScheduleUseCase } from "../../application/schedule/GetScheduleUseCase";
import { GetScheduleByDateUseCase } from "../../application/schedule/GetScheduleByDateUseCase";
import { GetScheduleByUserIdUseCase } from "../../application/schedule/GetScheduleByUserIdUseCase";
import { ResolveLessonRoomsUseCase } from "../../application/schedule/ResolveLessonRoomsUseCase";
import { ScheduleAccessPolicy } from "../../application/schedule/scheduleAccessPolicy";
import { ScheduleService } from "../../domain/services/ScheduleService";
import type { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import type { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validateParams } from "../middleware/validationMiddleware";
import { dateParamsSchema, userScheduleParamsSchema } from "../../domain/validation/readParamsSchemas";

/** Связь уроков с кабинетами на плане; без неё уроки отдаются без `roomId`. */
export interface LessonRoomsOptions {
  roomRepository: IRoomRepository;
  demoMode: boolean;
}

export const scheduleRoutes = (repository: IScheduleRepository, userRepository: IUserRepository, lessonRooms?: LessonRoomsOptions) => {
  const router = Router();
  const service = new ScheduleService(repository);
  const accessPolicy = new ScheduleAccessPolicy(userRepository);
  const controller = new ScheduleController(
    new GetScheduleUseCase(service),
    new GetScheduleByDateUseCase(service),
    new GetScheduleByUserIdUseCase(service, accessPolicy),
    userRepository,
    lessonRooms && { resolve: new ResolveLessonRoomsUseCase(lessonRooms.roomRepository), demoMode: lessonRooms.demoMode }
  );

  // Любой маршрут расписания — только для авторизованных; доступ к персональному решает use case (VIS-01)
  router.use(authMiddleware);
  router.get("/user/:userId/:date", validateParams(userScheduleParamsSchema), controller.getScheduleByUserId);
  // Групповые маршруты: расписание хранится по классу (group_id), но у строк старой схемы без класса ученика
  // в group_id лежит id ученика (миграция 031) — поэтому только сотрудники школы; STAFF — BE-24e
  const scheduleReaders = requireRoles("TEACHER", "STAFF", "ADMIN", "SUPERADMIN");
  router.get("/:groupId", scheduleReaders, controller.getSchedule);
  router.get("/:groupId/:date", scheduleReaders, validateParams(dateParamsSchema), controller.getScheduleByDate);

  return router;
};
