/*
 * Routes for story management endpoints
 */

import { RequestHandler, Router } from "express";
import { StoryController } from "../controllers/StoryController";
import { GetStoriesUseCase } from "../../application/story/GetStoriesUseCase";
import { MarkStoryAsViewedUseCase } from "../../application/story/MarkStoryAsViewedUseCase";
import { SetStoryLikeUseCase } from "../../application/story/SetStoryLikeUseCase";
import { GetStoryLikesUseCase } from "../../application/story/GetStoryLikesUseCase";
import { CreateStoryUseCase } from "../../application/story/CreateStoryUseCase";
import { UpdateStoryUseCase } from "../../application/story/UpdateStoryUseCase";
import { DeleteStoryUseCase } from "../../application/story/DeleteStoryUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { validate, validateParams } from "../middleware/validationMiddleware";
import { createStorySchema, storyIdParamsSchema, updateStorySchema } from "../../domain/validation/storySchemas";
import type { IStoryRepository } from "../../domain/repositories/IStoryRepository";
import type { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import type { StoryMusicUploadOptions } from "../../application/story/UploadStoryMusicUseCase";
import { storyMusicUpload } from "./storyMusicUpload";
import { addImportRoutes } from "./excelImport";
import { SheetImport } from "../../application/import/SheetImport";
import { storyImport } from "../../application/story/storyImport";
import { storyImportTemplate } from "../../application/story/storyImportSheet";
import type { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";

export const storyRoutes = (
  storyRepository: IStoryRepository,
  auditRepository?: IAuditRepository,
  musicUpload?: StoryMusicUploadOptions,
  spreadsheet?: ISpreadsheet
) => {
  const router = Router();
  const getStoriesUseCase = new GetStoriesUseCase(storyRepository);
  const markStoryAsViewedUseCase = new MarkStoryAsViewedUseCase(storyRepository);
  const createStoryUseCase = new CreateStoryUseCase(storyRepository);
  const updateStoryUseCase = new UpdateStoryUseCase(storyRepository);
  const deleteStoryUseCase = new DeleteStoryUseCase(storyRepository);

  const controller = new StoryController(
    getStoriesUseCase,
    markStoryAsViewedUseCase,
    createStoryUseCase,
    updateStoryUseCase,
    deleteStoryUseCase,
    new SetStoryLikeUseCase(storyRepository),
    new GetStoryLikesUseCase(storyRepository)
  );

  const storyId = validateParams(storyIdParamsSchema);
  const audit: RequestHandler[] = auditRepository ? [createAuditMiddleware(auditRepository, "/stories")] : [];
  // Просмотры и лайки в аудит не пишутся: только управление сторис (BE-162)
  const managers = requireRoles("ADMIN", "SUPERADMIN", "TEACHER");
  const storyManagers = [managers, ...audit];

  // Сторис не публичны (BE-34): все маршруты — только с токеном
  router.use(authMiddleware);
  router.get("/", controller.getStories);
  router.post("/:storyId/view", storyId, controller.markAsViewed);
  router.put("/:storyId/like", storyId, controller.like);
  router.delete("/:storyId/like", storyId, controller.unlike);
  // Имена поставивших лайк — только администрации (BE-265)
  router.get("/:storyId/likes", requireRoles("ADMIN", "SUPERADMIN"), storyId, controller.getLikes);

  // Управление — администрация и учителя
  if (spreadsheet) {
    addImportRoutes(router, {
      importer: new SheetImport(spreadsheet, storyImport(storyRepository)),
      templateName: "stories-template.xlsx",
      template: () => storyImportTemplate(spreadsheet),
      managers,
      audit,
    });
  }
  if (musicUpload) router.post("/music", storyManagers, storyMusicUpload(musicUpload));
  router.post("/", storyManagers, validate(createStorySchema), controller.createStory);
  router.put("/:storyId", storyManagers, storyId, validate(updateStorySchema), controller.updateStory);
  router.delete("/:storyId", storyManagers, storyId, controller.deleteStory);

  return router;
};
