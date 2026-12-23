import { NextFunction, RequestHandler, Response } from "express";
import { AuthenticatedRequest } from "../types";

type AsyncHandler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<unknown>;

/**
 * Передаёт исключение async-обработчика в errorHandlerMiddleware. Express 4 сам этого не делает:
 * без обёртки запрос зависает, а процесс получает фатальный `unhandledRejection` (BE-141).
 */
export function asyncHandler(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
