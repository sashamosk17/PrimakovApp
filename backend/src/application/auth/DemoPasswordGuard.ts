import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Password } from "../../domain/value-objects/Password";
import { Result } from "../../shared/Result";

export const DEMO_PASSWORD_IN_PRODUCTION =
  "В БД есть учётки с демо-паролем, а DEMO_MODE не включён. Смените им пароль (сброс в админке) или задайте DEMO_MODE=true на демо-стенде";

// Размер пула потоков libuv по умолчанию: больше одновременных bcrypt всё равно не выполнится.
const COMPARE_BATCH_SIZE = 4;

/** node bcrypt не понимает префикс `$2y$` (PHP, htpasswd), хотя алгоритм тот же, что у `$2b$`. */
function matches(hash: string, password: string): Promise<boolean> {
  return Password.fromHash(hash.replace(/^\$2y\$/, "$2b$")).compare(password);
}

/** Сколько учёток имеют этот пароль. Одинаковые хеши (сиды) проверяются один раз. */
async function countAccountsWithPassword(hashes: string[], password: string): Promise<number> {
  const accountsByHash = new Map<string, number>();
  for (const hash of hashes) {
    accountsByHash.set(hash, (accountsByHash.get(hash) ?? 0) + 1);
  }

  const unique = [...accountsByHash];
  let count = 0;
  for (let start = 0; start < unique.length; start += COMPARE_BATCH_SIZE) {
    const batch = unique.slice(start, start + COMPARE_BATCH_SIZE);
    const found = await Promise.all(
      batch.map(async ([hash, accounts]) => ((await matches(hash, password)) ? accounts : 0))
    );
    count += found.reduce((sum, accounts) => sum + accounts, 0);
  }
  return count;
}

/**
 * BE-08: страховка на старте сервера. Без DEMO_MODE в БД не должно быть учёток с демо-паролем
 * (миграция 033 отключает только хеш из сидов; с другой солью или вручную пароль может вернуться).
 * Заблокированные учётки тоже считаются: администратор может их разблокировать.
 * Ошибка чтения — тоже отказ: без проверки сервер не стартует.
 */
export async function checkNoDemoPasswords(
  userRepository: IUserRepository,
  demoMode: boolean,
  demoPassword: string
): Promise<Result<void>> {
  if (demoMode) {
    return Result.ok();
  }

  const hashes = await userRepository.findPasswordHashes();
  if (hashes.isFailure) {
    return Result.fail(`Не удалось проверить демо-пароли: ${hashes.error}`);
  }
  const count = await countAccountsWithPassword(hashes.value ?? [], demoPassword);
  if (count > 0) {
    return Result.fail(`${DEMO_PASSWORD_IN_PRODUCTION} (учёток: ${count})`);
  }
  return Result.ok();
}
