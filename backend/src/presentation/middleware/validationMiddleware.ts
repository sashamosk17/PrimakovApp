import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";

type RequestPart = "body" | "params" | "query";

const validatePart = (part: RequestPart) => (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = schema.parse(req[part]);
      if (part === "body") req.body = parsed;
      if (part === "query") req.query = parsed as Request["query"];
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          status: "error",
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid input data",
            details: error.issues.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
      }
      next(error);
    }
  };
};

/**
 * Проверяет `req.body` по Zod-схеме; при ошибке — 400 VALIDATION_ERROR.
 * Контроллер получает результат разбора: `.trim()` и `.default()` применены, а поля,
 * которых нет в схеме, отброшены — новое поле тела нужно сначала описать в схеме.
 */
export const validate = validatePart("body");

/** Проверяет `req.params` (например, `:id`) по Zod-схеме; формат ошибки тот же. Сами `params` не меняются. */
export const validateParams = validatePart("params");

/** Проверяет `req.query`; контроллер получает результат разбора (числа и значения по умолчанию). */
export const validateQuery = validatePart("query");

// Legacy middleware for backward compatibility
export const validationMiddleware = (_req: Request, _res: Response, next: NextFunction) => {
  return next();
};
