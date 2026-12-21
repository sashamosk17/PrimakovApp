import { Router } from "express";
import { AuthController } from "../controllers/AuthController";
import { AuthService } from "../../domain/services/AuthService";
import { LoginUseCase } from "../../application/auth/LoginUseCase";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { createLoginAccountLimiters, createLoginIpLimiter } from "../../infrastructure/config/rateLimiter";
import { validate } from "../middleware/validationMiddleware";
import { loginSchema } from "../../domain/validation/authSchemas";

export const authRoutes = (userRepository: IUserRepository) => {
  const router = Router();
  const authService = new AuthService(userRepository);
  const controller = new AuthController(new LoginUseCase(authService));

  // Лимит по IP — до проверки тела, лимиты по учётке — после неё: нужен email (BE-138)
  router.post("/login", createLoginIpLimiter(), validate(loginSchema), createLoginAccountLimiters(), controller.login);
  // Регистрация закрыта (ACC-01): всегда 403 REGISTRATION_DISABLED, хватает общего лимита
  router.post("/register", controller.register);

  return router;
};
