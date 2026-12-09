import { User } from "../entities/User";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";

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
  /** Создание или обновление профиля. Для существующей учётки пароль и статус НЕ пишутся — см. updatePassword/setActive. */
  save(user: User): Promise<Result<void>>;
  /** Атомарно записывает только состояние пароля (хеш, обязательная смена, версия, срок временного пароля). */
  updatePassword(user: User): Promise<Result<void>>;
  /** Атомарно меняет только статус активности учётки. */
  setActive(id: string, isActive: boolean): Promise<Result<void>>;
  /** Число неудалённых учёток (в т.ч. заблокированных) с данным хешем пароля — для startup-guard BE-08. */
  countWithPasswordHash(passwordHash: string): Promise<Result<number>>;
  /** Физически удаляет учётки, мягко удалённые раньше cutoff (deleted_at < cutoff). Возвращает число удалённых. */
  purgeDeletedBefore(cutoff: Date): Promise<Result<number>>;
  findAll?(filter?: UserFilter): Promise<Result<PaginatedUsers>>;
  delete?(id: string): Promise<Result<void>>;
  countByRole?(): Promise<Result<Record<Role, number>>>;
}
