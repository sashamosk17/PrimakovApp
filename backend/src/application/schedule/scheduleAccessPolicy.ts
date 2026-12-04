import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Role } from "../../shared/types";

export const SCHEDULE_FORBIDDEN = "You cannot view this user's schedule";

export interface ScheduleRequester {
  userId: string;
  role: Role;
}

/** Роли, которым доступно персональное расписание любого пользователя (VIS-01). */
const UNRESTRICTED_ROLES: readonly Role[] = ["TEACHER", "ADMIN", "SUPERADMIN"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Своё расписание или роль без ограничений — без обращения к БД. */
export function canViewAnyScheduleOf(requester: ScheduleRequester, targetUserId: string): boolean {
  return requester.userId === targetUserId || UNRESTRICTED_ROLES.includes(requester.role);
}

/**
 * Доступ к расписанию (VIS-01): ученик видит своё, расписание классов и учителей,
 * но не персональное расписание других учеников.
 */
export class ScheduleAccessPolicy {
  constructor(private readonly userRepository: IUserRepository) {}

  /** Персональное расписание; несуществующий id для ученика неотличим от чужого. */
  async canViewUser(targetUserId: string, requester: ScheduleRequester): Promise<boolean> {
    if (canViewAnyScheduleOf(requester, targetUserId)) return true;
    const target = await this.userRepository.findById(targetUserId);
    return target.isSuccess && target.value?.role === "TEACHER";
  }

  /**
   * Ключ групповых маршрутов. В schedules.user_id хранятся и id групп, и id пользователей,
   * поэтому ключ, совпавший с пользователем, проверяется как персональное расписание.
   */
  async canViewKey(key: string, requester: ScheduleRequester): Promise<boolean> {
    if (canViewAnyScheduleOf(requester, key)) return true;
    const found = await this.userRepository.findById(key);
    if (found.isFailure) {
      // Postgres не сравнит не-UUID с uuid-колонкой — такой ключ точно группа; для UUID — закрываем доступ
      return !UUID_RE.test(key);
    }
    if (!found.value) return true;
    return found.value.role === "TEACHER";
  }
}
