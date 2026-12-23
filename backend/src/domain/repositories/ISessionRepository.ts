import { UserSession } from "../entities/UserSession";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";

/** Пока шёл вход, учётку заблокировали, удалили или сменили ей пароль либо роль: сессия не создана. */
export const SESSION_ACCOUNT_CHANGED = "Account has changed";

/** Учётка, по которой проверили вход (BE-257). */
export interface SessionAccount {
  passwordHash: string;
  role: Role;
}

/** Больше активных сессий у пользователя не бывает: вход сверх предела закрывает самую давнюю. */
export const MAX_ACTIVE_SESSIONS = 20;

/**
 * Сессии пользователя закрывает и `IUserRepository` — в одной транзакции со сменой пароля,
 * блокировкой, сменой роли и удалением учётки.
 */
export interface ISessionRepository {
  /**
   * Учётка неактивна или уже не совпадает с `account` — Result.fail(SESSION_ACCOUNT_CHANGED).
   * Сверх MAX_ACTIVE_SESSIONS закрывает самые давние.
   */
  create(session: UserSession, account?: SessionAccount): Promise<Result<void>>;
  /** Не отозванные и не истёкшие, от недавно активных к давним. */
  findActiveByUserId(userId: string, now: Date): Promise<Result<UserSession[]>>;
  /** Отзывает активную сессию этого пользователя; false — такой нет (в том числе если она чужая). */
  revoke(userId: string, sessionId: string, now: Date): Promise<Result<boolean>>;
  /** Записывает активность, если прошлая запись старше SESSION_TOUCH_INTERVAL_MS. */
  touch(sessionId: string, now: Date): Promise<Result<void>>;
  /** Сколько разных действующих учёток обращались к API не раньше since. Закрытые сессии считаются, пока не удалены. */
  countActiveUsersSince(since: Date): Promise<Result<number>>;
  /** Удаляет истёкшие и отозванные. Возвращает число удалённых. */
  deleteInactive(now: Date): Promise<Result<number>>;
}
