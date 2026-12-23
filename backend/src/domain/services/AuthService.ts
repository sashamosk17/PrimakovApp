import { IUserRepository } from "../repositories/IUserRepository";
import { ISessionRepository, SESSION_ACCOUNT_INACTIVE } from "../repositories/ISessionRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { User } from "../entities/User";
import { UserSession } from "../entities/UserSession";
import { Password } from "../value-objects/Password";
import { signToken } from "../../shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../shared/constants";

export const INVALID_CREDENTIALS = "Invalid credentials";
export const ACCOUNT_DISABLED = "Account is disabled";
export const TEMPORARY_PASSWORD_EXPIRED = "Temporary password has expired. Ask the administration to reset it.";

/** bcrypt-хеш случайной строки: для неизвестного email сверяем с ним, чтобы время ответа не выдавало, есть ли учётка. */
const DUMMY_PASSWORD = Password.fromHash("$2b$10$8Iw3TDnb8eAVWgAd1pp69OejBLJj5feLTL514FK4uA3mgmmx4GiSy");

/**
 * Токен несёт версию пароля: после смены или сброса пароля старые токены перестают приниматься.
 * `session` к этому моменту уже записана: токен без записи нельзя было бы отозвать (BE-164).
 */
export function issueAuthToken(user: User, session: UserSession): string {
  return signToken({
    userId: user.id,
    email: user.email.value,
    role: user.role,
    permissions: ROLE_PERMISSIONS[user.role],
    pv: user.passwordVersion,
    jti: session.id,
  });
}

export class AuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly sessionRepository: ISessionRepository
  ) {}

  public async login(email: string, password: string, userAgent?: string): Promise<Result<{ user: User; token: string }>> {
    const userResult = await this.userRepository.findByEmail(email);
    // Сбой хранилища — не «неверный пароль»: 500, в лимитах попыток не считается (BE-201)
    if (userResult.isFailure) {
      return storageFailure("Failed to load user for login", userResult.error);
    }
    if (!userResult.value) {
      await DUMMY_PASSWORD.compare(password);
      return Result.fail(INVALID_CREDENTIALS);
    }

    const user = userResult.value;
    if (!(await user.verify(password))) {
      return Result.fail(INVALID_CREDENTIALS);
    }
    // О блокировке и истёкшем временном пароле сообщаем только при верном пароле
    if (!user.isActive) {
      return Result.fail(ACCOUNT_DISABLED);
    }
    if (user.isTemporaryPasswordExpired()) {
      return Result.fail(TEMPORARY_PASSWORD_EXPIRED);
    }

    const session = UserSession.start(user.id, userAgent);
    const created = await this.sessionRepository.create(session);
    if (created.isFailure) {
      if (created.error === SESSION_ACCOUNT_INACTIVE) return Result.fail(ACCOUNT_DISABLED);
      return storageFailure("Failed to create session", created.error);
    }

    return Result.ok({ user, token: issueAuthToken(user, session) });
  }
}
