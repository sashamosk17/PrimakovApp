import { Request, Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { GetDailyQuoteUseCase } from "../../application/quote/GetDailyQuoteUseCase";
import { ManageQuotesUseCase, QUOTE_NOT_FOUND } from "../../application/quote/ManageQuotesUseCase";
import { Result } from "../../shared/Result";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { respondWithError } from "./respondWithError";

export class QuoteController {
  constructor(
    private readonly getDailyQuote: GetDailyQuoteUseCase,
    private readonly manageQuotes: ManageQuotesUseCase
  ) {}

  public today = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.getDailyQuote.execute((req as AuthenticatedRequest).user!.userId);
      if (result.isFailure) return respondWithError(res, next, result.error);
      const quote = result.value;
      if (!quote) return res.json({ status: "success", data: null });
      const { id, text, textEn, author, authorEn } = quote;
      return res.json({ status: "success", data: { id, text, textEn, author, authorEn } });
    } catch (error) {
      return next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.manageQuotes.list());

  public create = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, async () => {
      const result = await this.manageQuotes.create(req.body);
      if (result.isSuccess) {
        setAuditEntityId(res, result.value.id);
        res.status(201);
      }
      return result;
    });

  public update = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.manageQuotes.update(req.params.id, req.body));

  public remove = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.manageQuotes.delete(req.params.id));

  private async respond<T>(res: Response, next: NextFunction, action: () => Promise<Result<T>>) {
    try {
      const result = await action();
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === QUOTE_NOT_FOUND ? 404 : 400);
      }
      return res.json({ status: "success", data: result.value ?? {} });
    } catch (error) {
      return next(error);
    }
  }
}
