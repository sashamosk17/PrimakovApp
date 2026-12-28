/*
 * Routes for announcement management endpoints
 */

import { Router } from "express";
import { AnnouncementController } from "../controllers/AnnouncementController";
import { GetAnnouncementsUseCase } from "../../application/announcement/GetAnnouncementsUseCase";
import { GetAnnouncementByCategoryUseCase } from "../../application/announcement/GetAnnouncementByCategoryUseCase";
import type { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { authMiddleware } from "../middleware/authMiddleware";

export const announcementRoutes = (announcementRepository: IAnnouncementRepository, userRepository: IUserRepository) => {
  const router = Router();
  const getAnnouncementsUseCase = new GetAnnouncementsUseCase(announcementRepository, userRepository);
  const getAnnouncementByCategoryUseCase = new GetAnnouncementByCategoryUseCase(announcementRepository, userRepository);
  const controller = new AnnouncementController(getAnnouncementsUseCase, getAnnouncementByCategoryUseCase);

  // Объявления не публичны (BE-32): чтение — любой авторизованный пользователь
  router.use(authMiddleware);
  router.get("/", controller.getAnnouncements);
  // Создание — только администрация: POST /api/admin/announcements
  router.get("/category/:category", controller.getByCategory);

  return router;
};
