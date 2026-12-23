import { Request, Response, NextFunction } from "express";
import { AppError } from "../../shared/errors/AppError";
import { describeError } from "../../shared/describeError";

/** Ошибки body-parser (`express.json`) с кодом 4xx: известные типы → код ответа. */
const BODY_PARSER_ERRORS: Record<string, { code: string; message: string }> = {
  "entity.too.large": { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
  "entity.parse.failed": { code: "INVALID_JSON", message: "Request body is not valid JSON" },
};

function bodyParserError(err: Error): { status: number; code: string; message: string } | null {
  const { status, type } = err as Error & { status?: unknown; type?: unknown };
  if (typeof status !== "number" || status < 400 || status >= 500 || typeof type !== "string") {
    return null;
  }
  const known = BODY_PARSER_ERRORS[type];
  return known
    ? { status, ...known }
    : { status, code: "BAD_REQUEST", message: "Invalid request body" };
}

export const errorHandlerMiddleware = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  // Текст исключения парсера (позиция, фрагмент тела) клиенту не отдаём
  const parserError = bodyParserError(err);
  if (parserError) {
    return res.status(parserError.status).json({
      status: "error",
      error: { code: parserError.code, message: parserError.message }
    });
  }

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
  console.error("Unhandled error:", describeError(err));
  return res.status(500).json({
    status: "error",
    error: {
      code: "INTERNAL_ERROR",
      message: "Internal server error"
    }
  });
};
