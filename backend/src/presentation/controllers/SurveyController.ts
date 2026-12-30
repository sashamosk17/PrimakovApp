import { NextFunction, Response } from "express";
import { ManageSurveyQuestionsUseCase, SURVEY_QUESTION_NOT_FOUND } from "../../application/survey/ManageSurveyQuestionsUseCase";
import {
  ManageSurveysUseCase, SURVEY_ENDS_IN_PAST, SURVEY_NOT_CLOSED, SURVEY_NOT_FOUND, SURVEY_STARTED, SURVEY_TARGET_INVALID,
} from "../../application/survey/ManageSurveysUseCase";
import { SurveyResultsUseCase } from "../../application/survey/SurveyResultsUseCase";
import { INVALID_ANSWERS, NOT_MY_TEACHER, SURVEY_NOT_OPEN, TakeSurveyUseCase } from "../../application/survey/TakeSurveyUseCase";
import { ISurveyRepository, SURVEY_ALREADY_SUBMITTED } from "../../domain/repositories/ISurveyRepository";
import type { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { AppError } from "../../shared/errors/AppError";
import { Result } from "../../shared/Result";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { XLSX_TYPE } from "../routes/excelImport";
import { AuthenticatedRequest } from "../types";

/** Код ошибки читает клиент: текст он показывает на своём языке. */
const FAILURES: Record<string, { status: number; code: string }> = {
  [SURVEY_NOT_FOUND]: { status: 404, code: "SURVEY_NOT_FOUND" },
  [SURVEY_STARTED]: { status: 409, code: "SURVEY_STARTED" },
  [SURVEY_NOT_CLOSED]: { status: 409, code: "SURVEY_NOT_CLOSED" },
  [SURVEY_ENDS_IN_PAST]: { status: 400, code: "SURVEY_ENDS_IN_PAST" },
  [SURVEY_TARGET_INVALID]: { status: 400, code: "SURVEY_TARGET_INVALID" },
  [SURVEY_QUESTION_NOT_FOUND]: { status: 404, code: "SURVEY_QUESTION_NOT_FOUND" },
  [SURVEY_NOT_OPEN]: { status: 409, code: "SURVEY_NOT_OPEN" },
  [SURVEY_ALREADY_SUBMITTED]: { status: 409, code: "SURVEY_ALREADY_SUBMITTED" },
  [NOT_MY_TEACHER]: { status: 403, code: "NOT_MY_TEACHER" },
  [INVALID_ANSWERS]: { status: 400, code: "INVALID_ANSWERS" },
};

function unwrap<T>(result: Result<T>): T {
  if (result.isSuccess) return result.value;
  const failure = FAILURES[result.error!];
  if (!failure) throw new Error(result.error);
  throw new AppError(result.error!, failure.status, failure.code);
}

/** СОП: анкеты учеников, результаты учителей, управление (BE-295, BE-296). */
export class SurveyController {
  private readonly manage: ManageSurveysUseCase;
  private readonly questions: ManageSurveyQuestionsUseCase;
  private readonly take: TakeSurveyUseCase;
  private readonly results: SurveyResultsUseCase;

  constructor(surveys: ISurveyRepository) {
    this.manage = new ManageSurveysUseCase(surveys);
    this.questions = new ManageSurveyQuestionsUseCase(surveys);
    this.take = new TakeSurveyUseCase(surveys);
    this.results = new SurveyResultsUseCase(surveys);
  }

  listOpen = async (req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.take.listOpen(req.user!.userId)) });

  submit = async (req: AuthenticatedRequest, res: Response) => {
    unwrap(await this.take.submit(req.params.id, req.user!.userId, req.body));
    return res.status(201).json({ status: "success", data: {} });
  };

  myResults = async (req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.results.forTeacher(req.user!.userId)) });

  list = async (_req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.manage.list()) });

  options = async (_req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.manage.options()) });

  listQuestions = async (_req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.questions.list()) });

  createQuestion = async (req: AuthenticatedRequest, res: Response) => {
    const question = unwrap(await this.questions.create(req.body));
    setAuditEntityId(res, question.id);
    return res.status(201).json({ status: "success", data: question });
  };

  updateQuestion = async (req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.questions.update(req.params.id, req.body)) });

  removeQuestion = async (req: AuthenticatedRequest, res: Response) => {
    unwrap(await this.questions.remove(req.params.id));
    return res.json({ status: "success", data: {} });
  };

  create = async (req: AuthenticatedRequest, res: Response) => {
    const survey = unwrap(await this.manage.create(req.body));
    setAuditEntityId(res, survey.id);
    return res.status(201).json({ status: "success", data: survey });
  };

  update = async (req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.manage.update(req.params.id, req.body)) });

  remove = async (req: AuthenticatedRequest, res: Response) => {
    unwrap(await this.manage.remove(req.params.id));
    return res.json({ status: "success", data: {} });
  };

  publish = async (req: AuthenticatedRequest, res: Response) => {
    unwrap(await this.manage.publish(req.params.id));
    return res.json({ status: "success", data: {} });
  };

  adminResults = async (req: AuthenticatedRequest, res: Response) =>
    res.json({ status: "success", data: unwrap(await this.results.forAdmin(req.params.id)) });

  hideComment = async (req: AuthenticatedRequest, res: Response) => {
    unwrap(await this.results.setCommentHidden(req.params.id, req.params.commentId, req.body.isHidden));
    return res.json({ status: "success", data: {} });
  };

  exportResults = (spreadsheet: ISpreadsheet) => async (req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
    const { lang } = req.query as unknown as { lang: "ru" | "en" };
    const file = await spreadsheet.write(unwrap(await this.results.exportSheets(req.params.id, lang)));
    return res.attachment("teaching-survey.xlsx").type(XLSX_TYPE).send(file);
  };
}
