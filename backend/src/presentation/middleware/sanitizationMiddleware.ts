import { Request, Response, NextFunction } from "express";
import { DomainError } from "../../shared/errors/DomainError";

/** Предел вложенности тела: самые глубокие Zod-схемы укладываются в 4 уровня */
export const MAX_BODY_DEPTH = 20;

/**
 * Basic sanitization middleware to prevent XSS
 * Removes potentially dangerous characters from string inputs
 */
export const sanitizeInput = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  next();
};

/** `depth` — сколько объектов и массивов уже открыто над `obj`. */
function sanitizeObject(obj: unknown, depth = 0): unknown {
  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }

  if (obj && typeof obj === 'object' && depth >= MAX_BODY_DEPTH) {
    throw new DomainError("Request body is nested too deeply", "BODY_TOO_DEEP");
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item, depth + 1));
  }

  if (obj && typeof obj === 'object') {
    const sanitized: Record<string, unknown> = {};
    const source = obj as Record<string, unknown>;
    for (const key in source) {
      // Assigning "__proto__" would replace the prototype and hide its fields from Zod .strict()
      if (key === '__proto__') continue;
      sanitized[key] = sanitizeObject(source[key], depth + 1);
    }
    return sanitized;
  }

  return obj;
}

function sanitizeString(str: string): string {
  // Remove null bytes
  str = str.replace(/\0/g, '');

  // Trim whitespace
  str = str.trim();

  // Note: We don't escape HTML here because:
  // 1. This is an API backend, not rendering HTML
  // 2. Frontend should handle escaping when displaying
  // 3. Database uses parameterized queries (SQL injection protected)

  return str;
}
