import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";

export const DEMO_PASSWORD_IN_PRODUCTION =
  "В БД есть учётки с демо-паролем, а DEMO_MODE не включён. Смените им пароль (сброс в админке) или задайте DEMO_MODE=true на демо-стенде";

/**
 * BE-08: страховка на старте сервера. Без DEMO_MODE в БД не должно быть учёток с демо-хешем
 * (миграция 033 их отключает, но они могут вернуться вручную или из бэкапа).
 * Заблокированные учётки тоже считаются: администратор может их разблокировать.
 * Ошибка чтения — тоже отказ: без проверки сервер не стартует.
 */
export async function checkNoDemoPasswords(
  userRepository: IUserRepository,
  demoMode: boolean,
  demoPasswordHash: string
): Promise<Result<void>> {
  if (demoMode) {
    return Result.ok();
  }

  const count = await userRepository.countWithPasswordHash(demoPasswordHash);
  if (count.isFailure) {
    return Result.fail(`Не удалось проверить демо-пароли: ${count.error}`);
  }
  if ((count.value ?? 0) > 0) {
    return Result.fail(`${DEMO_PASSWORD_IN_PRODUCTION} (учёток: ${count.value})`);
  }
  return Result.ok();
}
