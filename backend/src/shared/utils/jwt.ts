import jwt from "jsonwebtoken";
import { TOKEN_TTL_SECONDS } from "../constants";
import { AuthPayload } from "../types";

// Запасной секрет допустим только в тестах (Jest выставляет NODE_ENV=test);
// в любом другом окружении без JWT_SECRET подпись и проверка токенов падают.
const TEST_ONLY_SECRET = "test_only_jwt_secret_primakov_school_0123456789";
// Алгоритм задаётся явно и не выбирается по заголовку токена.
const JWT_ALGORITHM = "HS256";

const getSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "test") return TEST_ONLY_SECRET;
  throw new Error("JWT_SECRET is not configured");
};

export const signToken = (payload: AuthPayload): string => {
  return jwt.sign(payload, getSecret(), { algorithm: JWT_ALGORITHM, expiresIn: TOKEN_TTL_SECONDS });
};

export const verifyToken = (token: string): AuthPayload => {
  return jwt.verify(token, getSecret(), { algorithms: [JWT_ALGORITHM] }) as AuthPayload;
};
