import helmet from "helmet";
import type { RequestHandler } from "express";

/**
 * Заголовки безопасности для API и раздаваемой админки (admin-web/dist).
 *
 * CSP: скрипты только со своего origin (админка хранит токен в localStorage),
 * XHR только на свой origin. Стили допускают 'unsafe-inline' — React-атрибуты style;
 * шрифты Google Fonts подключает admin-web/index.html; картинки и музыка сторис — внешние https-ссылки.
 * upgrade-insecure-requests выключен: прод-сервер доступен и по http (IP:3000).
 */
export function securityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        mediaSrc: ["'self'", "https:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
}
