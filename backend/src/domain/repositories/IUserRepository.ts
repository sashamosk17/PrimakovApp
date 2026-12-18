import { User } from "../entities/User";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";

/**
 * Ошибка операции, после которой не осталось бы ни одного активного SUPERADMIN (BE-136).
 * Проверку делает репозиторий атомарно: delete, setActive(false) и setRole.
 */
export const LAST_SUPERADMIN = "Cannot remove the last active superadmin";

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

export interface IUserRepository {
  findById(id: string): Promise<Result<User | null>>;
  findByEmail(email: string): Promise<Result<User | null>>;
  findByRole(role: Role): Promise<Result<User[]>>;
  /** Создание или обновление профиля. Для существующей учётки пароль, статус и роль НЕ пишутся — см. updatePassword/setActive/setRole. */
  save(user: User): Promise<Result<void>>;
  /** Атомарно записывает только состояние пароля (хеш, обязательная смена, версия, срок временного пароля). */
  updatePassword(user: User): Promise<Result<void>>;
  /** Атомарно меняет только статус активности учётки. Блокировка последнего активного SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  setActive(id: string, isActive: boolean): Promise<Result<void>>;
  /** Атомарно меняет только роль. Понижение последнего активного SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  setRole(id: string, role: Role): Promise<Result<void>>;
  /** Хеши паролей всех неудалённых учёток (в т.ч. заблокированных) — только для startup-guard BE-08. */
  findPasswordHashes(): Promise<Result<string[]>>;
  /** Физически удаляет учётки, мягко удалённые раньше cutoff (deleted_at < cutoff). Возвращает число удалённых. */
  purgeDeletedBefore(cutoff: Date): Promise<Result<number>>;
  findAll?(filter?: UserFilter): Promise<Result<PaginatedUsers>>;
  /** Мягкое удаление. Последний активный SUPERADMIN — Result.fail(LAST_SUPERADMIN). */
  delete(id: string): Promise<Result<void>>;
  countByRole?(): Promise<Result<Record<Role, number>>>;
}
