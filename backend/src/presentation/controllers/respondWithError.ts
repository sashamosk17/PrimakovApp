import { NextFunction, Response } from "express";
import { STORAGE_FAILURE } from "../../shared/storageFailure";

/** Ответ на неудачу use case: сбой хранилища → 500 через errorHandlerMiddleware, иначе — `status` и текст ошибки. */
export function respondWithError(res: Response, next: NextFunction, error: string | undefined, status = 400): void {
  if (error === STORAGE_FAILURE) {
    next(new Error(STORAGE_FAILURE));
    return;
  }
  res.status(status).json({ status: "error", error: { message: error } });
}
