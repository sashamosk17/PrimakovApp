import { User } from "../../domain/entities/User";
import { Password } from "../../domain/value-objects/Password";
import { generateTemporaryPassword } from "../../shared/utils/temporaryPassword";

/** Сколько действует временный пароль, выданный администрацией. */
export const TEMPORARY_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Временный пароль показывается администратору один раз и нигде не хранится в открытом виде. */
export interface TemporaryCredentials {
  temporaryPassword: string;
  temporaryPasswordExpiresAt: Date;
}

/** Выдаёт учётке новый временный пароль: смена при входе обязательна, прежние токены отозваны. */
export async function assignTemporaryPassword(user: User, now: Date = new Date()): Promise<TemporaryCredentials> {
  const temporaryPassword = generateTemporaryPassword();
  const temporaryPasswordExpiresAt = new Date(now.getTime() + TEMPORARY_PASSWORD_TTL_MS);
  user.issueTemporaryPassword(await Password.create(temporaryPassword), temporaryPasswordExpiresAt, now);
  return { temporaryPassword, temporaryPasswordExpiresAt };
}
