import { Request, Response, NextFunction } from "express";
import { LoginUseCase } from "../../application/auth/LoginUseCase";
import { ACCOUNT_DISABLED, TEMPORARY_PASSWORD_EXPIRED } from "../../domain/services/AuthService";
import { STORAGE_FAILURE } from "../../shared/storageFailure";
import { respondWithError } from "./respondWithError";

/** Машиночитаемые коды ошибок входа — клиенты показывают по ним понятный текст. */
const LOGIN_ERROR_CODES: Record<string, string> = {
  [ACCOUNT_DISABLED]: "ACCOUNT_DISABLED",
  [TEMPORARY_PASSWORD_EXPIRED]: "TEMPORARY_PASSWORD_EXPIRED",
};

export class AuthController {
  constructor(private readonly loginUseCase: LoginUseCase) {}

  public login = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body;
      const result = await this.loginUseCase.execute(email, password, req.headers["user-agent"]);
      if (result.isFailure) {
        if (result.error === STORAGE_FAILURE) return respondWithError(res, next, result.error);
        const code = LOGIN_ERROR_CODES[result.error as string] ?? "INVALID_CREDENTIALS";
        return res.status(401).json({ status: "error", error: { code, message: result.error } });
      }
      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };

  /**
   * Самостоятельная регистрация закрыта (ACC-01): аккаунты с корпоративной почтой
   * создаёт администрация. Эндпоинт оставлен, чтобы старые версии приложения получили понятный ответ.
   */
  public register = (_req: Request, res: Response) => {
    return res.status(403).json({
      status: "error",
      error: {
        code: "REGISTRATION_DISABLED",
        message: "Self-registration is disabled. Accounts are issued by the school administration.",
      },
    });
  };
}
