import { Router } from "express";
import type { ISurveyRepository } from "../../domain/repositories/ISurveyRepository";
import type { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import {
  hideCommentSchema, surveyCommentParamsSchema, surveyExportQuerySchema, surveyFormSchema, surveyIdParamsSchema,
  surveyQuestionIdParamsSchema, surveyQuestionSchema, surveySchema,
} from "../../domain/validation/surveySchemas";
import { SurveyController } from "../controllers/SurveyController";
import { asyncHandler } from "../middleware/asyncHandler";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";

/** `/api/surveys`: анкеты ученика и результаты учителя. Отправка анкеты в журнал не пишется: она анонимна. */
export function surveyRoutes(surveys: ISurveyRepository): Router {
  const router = Router();
  const controller = new SurveyController(surveys);
  router.use(authMiddleware);
  router.get("/open", requireRoles("STUDENT"), asyncHandler(controller.listOpen));
  router.post(
    "/:id/forms", requireRoles("STUDENT"), validateParams(surveyIdParamsSchema), validate(surveyFormSchema), asyncHandler(controller.submit)
  );
  router.get("/my-results", requireRoles("TEACHER"), asyncHandler(controller.myResults));
  return router;
}

/** `/surveys` роутера /admin. Подключать после проверки роли ADMIN и SUPERADMIN. */
export function addSurveyAdminRoutes(router: Router, surveys: ISurveyRepository, spreadsheet?: ISpreadsheet): void {
  const controller = new SurveyController(surveys);
  const surveyId = validateParams(surveyIdParamsSchema);
  router.get("/surveys", asyncHandler(controller.list));
  router.get("/surveys/options", asyncHandler(controller.options));
  const questionId = validateParams(surveyQuestionIdParamsSchema);
  router.get("/surveys/questions", asyncHandler(controller.listQuestions));
  router.post("/surveys/questions", validate(surveyQuestionSchema), asyncHandler(controller.createQuestion));
  router.put("/surveys/questions/:id", questionId, validate(surveyQuestionSchema), asyncHandler(controller.updateQuestion));
  router.delete("/surveys/questions/:id", questionId, asyncHandler(controller.removeQuestion));
  router.post("/surveys", validate(surveySchema), asyncHandler(controller.create));
  router.put("/surveys/:id", surveyId, validate(surveySchema), asyncHandler(controller.update));
  router.delete("/surveys/:id", surveyId, asyncHandler(controller.remove));
  router.post("/surveys/:id/publish", surveyId, asyncHandler(controller.publish));
  router.get("/surveys/:id/results", surveyId, asyncHandler(controller.adminResults));
  router.patch(
    "/surveys/:id/comments/:commentId", validateParams(surveyCommentParamsSchema), validate(hideCommentSchema), asyncHandler(controller.hideComment)
  );
  if (spreadsheet) {
    router.get(
      "/surveys/:id/results/export", surveyId, validateQuery(surveyExportQuerySchema), asyncHandler(controller.exportResults(spreadsheet))
    );
  }
}
