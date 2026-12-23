import {
  IUserRepository,
  LAST_SUPERADMIN,
  USER_NOT_FOUND,
  USER_ROLE_CHANGED,
} from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, canManageAccount } from "./userManagementPolicy";

const WRITE_REFUSALS = [LAST_SUPERADMIN, USER_NOT_FOUND, USER_ROLE_CHANGED];

/**
 * Запись в чужую учётку, привязанная к роли, по которой проверены права (BE-180): репозиторий сверяет
 * expectedRole под блокировкой строки. Если роль успела смениться, ничего не записано: новая роль актору
 * недоступна → ACCOUNT_MANAGEMENT_FORBIDDEN, доступна → USER_ROLE_CHANGED (повторить запрос).
 */
export async function writeManagedAccount(
  userRepo: IUserRepository,
  actor: Actor,
  target: User,
  failureMessage: string,
  write: (expectedRole: Role) => Promise<Result<void>>
): Promise<Result<void>> {
  const written = await write(target.role);
  if (written.isSuccess) return written;
  if (written.error !== USER_ROLE_CHANGED) {
    return repositoryFailure(failureMessage, written.error, WRITE_REFUSALS);
  }

  const fresh = await userRepo.findById(target.id);
  if (fresh.isFailure) return storageFailure("Failed to reload user", fresh.error);
  if (!fresh.value) return Result.fail(USER_NOT_FOUND);
  return Result.fail(canManageAccount(actor, fresh.value.role) ? USER_ROLE_CHANGED : ACCOUNT_MANAGEMENT_FORBIDDEN);
}
