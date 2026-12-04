import { Request, Response, NextFunction } from "express";
import { AppError } from "../../shared/errors/AppError";

export const errorHandlerMiddleware = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      status: "error",
      error: {
        code: err.code,
        message: err.message
      }
    });
  }

  // Текст внутренней ошибки (SQL, пути, секреты) клиенту не отдаём — только в серверный лог
  console.error("Unhandled error:", err);
  return res.status(500).json({
    status: "error",
    error: {
      code: "INTERNAL_ERROR",
      message: "Internal server error"
    }
  });
};
