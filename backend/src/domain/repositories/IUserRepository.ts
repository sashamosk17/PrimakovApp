import { User } from "../entities/User";
import { UserSession } from "../entities/UserSession";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";

/**
 * Ошибка операции, после которой не осталось бы ни одного активного SUPERADMIN (BE-136).
 * Проверку делает репозиторий атомарно: delete, setActive(false) и update с ролью или статусом.
 */
export const LAST_SUPERADMIN = "Cannot remove the last active superadmin";

/** Неудалённой учётки с таким id нет. */
export const USER_NOT_FOUND = "User not found";

/** Email уже занят другой учёткой, в том числе удалённой, но ещё не стёртой (UNIQUE в БД). */
export const USER_EMAIL_TAKEN = "User with this email already exists";

/** Роль учётки изменилась после того, как по ней проверили права (BE-139, BE-180). */
export const USER_PASSWORD_CHANGED = "Password was changed by another request";
export const USER_ROLE_CHANGED = "User role was changed by another request, please reload";

/** Изменяемые поля учётки: undefined — не менять; null или пустая строка очищает необязательное поле. */
export interface UserChanges {
  email?: string;
  firstName?: string;
  lastName?: string;
  middleName?: string | null;
  role?: Role;
  isActive?: boolean;
  groupName?: string | null;
  birthDate?: string | null;
  phone?: string | null;
  telegram?: string | null;
  showPhone?: boolean;
  showTelegram?: boolean;
  avatarUrl?: string | null;
  twoFactorEnabled?: boolean;
  isBoarding?: boolean;
}

/** Смена пароля самим пользователем. */
export interface OwnPasswordChange {
  /** Хеш, с которым сверен текущий пароль. */
  previousHash: string;
  /** Создаётся в той же транзакции, после закрытия прежних. */
  session: UserSession;
}

/** Учётка и сессия запроса; session — null, если такой сессии у этого пользователя нет. */
export interface UserWithSession {
  user: User;
  session: UserSession | null;
}

export interface UserFilter {
  page?: number;
  limit?: number;
  search?: string;
  role?: Role;
  isActive?: boolean;
  groupName?: string;
}

export interface PaginatedUsers {
  users: User[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * expectedRole в методах записи — роль, по которой проверены права. Она сверяется с текущей атомарно с записью:
 * не совпала → Result.fail(USER_ROLE_CHANGED), учётка не меняется.
 *
 * Смена пароля и роли, блокировка и удаление в той же транзакции закрывают сессии пользователя (BE-164).
 */
export interface IUserRepository {
  findById(id: string): Promise<Result<User | null>>;
  /** Учётка (без фото) вместе с сессией одним запросом — для sessionGuard. Сессия любая, в том числе отозванная или истёкшая. */
  findByIdWithSession(id: string, sessionId: string): Promise<Result<UserWithSession | null>>;
  findByEmail(email: string): Promise<Result<User | null>>;
  /** Без фото, как и findAll: см. User.avatarOmitted (BE-254). */
  findByRole(role: Role): Promise<Result<User[]>>;
  /** Id действующих учеников класса; регистр и знаки в имени класса не важны: `10-А` и `10а` — один класс. */
  findClassStudentIds(groupName: string): Promise<Result<string[]>>;
  /**
   * Создание учётки. Для существующей перезаписывает весь профиль (кроме пароля, статуса и роли) —
   * для изменения используйте update, иначе откатится параллельная правка (BE-139).
   * Email занят — Result.fail(USER_EMAIL_TAKEN).
   */
  save(user: User): Promise<Result<void>>;
  /**
   * Атомарно записывает только состояние пароля (хеш, обязательная смена, версия, срок временного пароля).
   * own: пароль уже сменили или сбросили — Result.fail(USER_PASSWORD_CHANGED), учётка и сессии не меняются.
   */
  updatePassword(user: User, expectedRole?: Role, own?: OwnPasswordChange): Promise<Result<void>>;
  /** Атомарно меняет только статус активности учётки. Блокировка последнего активного SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  setActive(id: string, isActive: boolean, expectedRole?: Role): Promise<Result<void>>;
  /**
   * Атомарно пишет только переданные поля неудалённой учётки и возвращает её свежее состояние.
   * Понижение или блокировка последнего активного SUPERADMIN — Result.fail(LAST_SUPERADMIN).
   * Email занят — Result.fail(USER_EMAIL_TAKEN).
   */
  update(id: string, changes: UserChanges, expectedRole?: Role): Promise<Result<User>>;
  /** Хеши паролей всех неудалённых учёток (в т.ч. заблокированных) — только для startup-guard BE-08. */
  findPasswordHashes(): Promise<Result<string[]>>;
  /**
   * Физически удаляет учётки, мягко удалённые раньше cutoff (deleted_at < cutoff), и одной операцией
   * обезличивает остающиеся записи: заявки, объявления, баллы Домов, аудит (BE-68). Возвращает число удалённых.
   */
  purgeDeletedBefore(cutoff: Date): Promise<Result<number>>;
  findAll?(filter?: UserFilter): Promise<Result<PaginatedUsers>>;
  /** Мягкое удаление; отчество стирается сразу. Последний активный SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  delete(id: string, expectedRole?: Role): Promise<Result<void>>;
  countByRole?(): Promise<Result<Record<Role, number>>>;
}
