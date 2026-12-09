import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";

type RequestPart = "body" | "params";

const validatePart = (part: RequestPart) => (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      schema.parse(req[part]);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          status: "error",
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid input data",
            details: error.issues.map((e: any) => ({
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

/** Проверяет `req.body` по Zod-схеме; при ошибке — 400 VALIDATION_ERROR. */
export const validate = validatePart("body");

/** Проверяет `req.params` (например, `:id`) по Zod-схеме; формат ошибки тот же. */
export const validateParams = validatePart("params");

// Legacy middleware for backward compatibility
export const validationMiddleware = (_req: Request, _res: Response, next: NextFunction) => {
  return next();
};
