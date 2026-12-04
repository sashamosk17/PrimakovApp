import { Request, Response, NextFunction } from "express";
import { LoginUseCase } from "../../application/auth/LoginUseCase";

export class AuthController {
  constructor(private readonly loginUseCase: LoginUseCase) {}

  public login = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body;
      const result = await this.loginUseCase.execute(email, password);
      if (result.isFailure) {
        return res.status(401).json({ status: "error", error: { message: result.error } });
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
