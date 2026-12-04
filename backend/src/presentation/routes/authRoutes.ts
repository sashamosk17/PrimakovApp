import { Router } from "express";
import { AuthController } from "../controllers/AuthController";
import { AuthService } from "../../domain/services/AuthService";
import { LoginUseCase } from "../../application/auth/LoginUseCase";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { authRateLimiter } from "../../infrastructure/config/rateLimiter";
import { validate } from "../middleware/validationMiddleware";
import { loginSchema } from "../../domain/validation/authSchemas";

export const authRoutes = (userRepository: IUserRepository) => {
  const router = Router();
  const authService = new AuthService(userRepository);
  const controller = new AuthController(new LoginUseCase(authService));

  // Apply rate limiting and validation to auth endpoints
  router.post("/login", authRateLimiter, validate(loginSchema), controller.login);
  // Регистрация закрыта (ACC-01): всегда 403 REGISTRATION_DISABLED
  router.post("/register", authRateLimiter, controller.register);

  return router;
};
