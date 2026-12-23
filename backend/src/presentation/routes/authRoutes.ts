import { Router } from "express";
import { AuthController } from "../controllers/AuthController";
import { AuthService } from "../../domain/services/AuthService";
import { LoginUseCase } from "../../application/auth/LoginUseCase";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import type { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { createLoginLimiters } from "../../infrastructure/config/rateLimiter";
import { validate } from "../middleware/validationMiddleware";
import { loginSchema } from "../../domain/validation/authSchemas";

export const authRoutes = (userRepository: IUserRepository, sessionRepository: ISessionRepository) => {
  const router = Router();
  const authService = new AuthService(userRepository, sessionRepository);
  const controller = new AuthController(new LoginUseCase(authService));

  // Лимит по IP — до проверки тела, лимиты по учётке — после неё: нужен email (BE-138)
  const loginLimiters = createLoginLimiters();
  router.post("/login", loginLimiters.byIp, validate(loginSchema), loginLimiters.byAccount, controller.login);
  // Регистрация закрыта (ACC-01): всегда 403 REGISTRATION_DISABLED, хватает общего лимита
  router.post("/register", controller.register);

  return router;
};
