import { User } from "../entities/User";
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
export const USER_ROLE_CHANGED = "User role was changed by another request, please reload";

/** Изменяемые поля учётки: undefined — не менять; null или пустая строка очищает необязательное поле. */
export interface UserChanges {
  email?: string;
  firstName?: string;
  lastName?: string;
  role?: Role;
  isActive?: boolean;
  groupName?: string | null;
  birthDate?: string | null;
  phone?: string | null;
  telegram?: string | null;
  avatarUrl?: string | null;
  twoFactorEnabled?: boolean;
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
 */
export interface IUserRepository {
  findById(id: string): Promise<Result<User | null>>;
  findByEmail(email: string): Promise<Result<User | null>>;
  findByRole(role: Role): Promise<Result<User[]>>;
  /**
   * Создание учётки. Для существующей перезаписывает весь профиль (кроме пароля, статуса и роли) —
   * для изменения используйте update, иначе откатится параллельная правка (BE-139).
   * Email занят — Result.fail(USER_EMAIL_TAKEN).
   */
  save(user: User): Promise<Result<void>>;
  /** Атомарно записывает только состояние пароля (хеш, обязательная смена, версия, срок временного пароля). */
  updatePassword(user: User, expectedRole?: Role): Promise<Result<void>>;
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
  /** Мягкое удаление. Последний активный SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  delete(id: string, expectedRole?: Role): Promise<Result<void>>;
  countByRole?(): Promise<Result<Record<Role, number>>>;
}
