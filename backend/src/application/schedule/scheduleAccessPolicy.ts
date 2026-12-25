import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Role } from "../../shared/types";
import { Result } from "../../shared/Result";

export const SCHEDULE_FORBIDDEN = "You cannot view this user's schedule";

export interface ScheduleRequester {
  userId: string;
  role: Role;
}

/** Роли, которым доступно персональное расписание любого пользователя (VIS-01; STAFF — только чтение, BE-24e). */
const UNRESTRICTED_ROLES: readonly Role[] = ["TEACHER", "STAFF", "ADMIN", "SUPERADMIN"];

/** Своё расписание или роль без ограничений — без обращения к БД. */
export function canViewAnyScheduleOf(requester: ScheduleRequester, targetUserId: string): boolean {
  return requester.userId === targetUserId || UNRESTRICTED_ROLES.includes(requester.role);
}

/** Расписание всех классов: те же роли, что у групповых маршрутов `/schedule/:groupId`. */
export function canViewAllGroups(role: Role): boolean {
  return UNRESTRICTED_ROLES.includes(role);
}

/** ДЗ урока (текст и отметка): у STAFF доступа к домашним заданиям нет (BE-96). */
export function canViewHomework(role: Role): boolean {
  return role !== "STAFF";
}

/** Комментарий к замене учителя («болеет») — ПДн: ученики и STAFF его не видят (BE-213). */
export function canViewSubstitutionComment(role: Role): boolean {
  return role === "TEACHER" || role === "ADMIN" || role === "SUPERADMIN";
}

/**
 * Доступ к персональному расписанию (VIS-01): ученик видит своё и расписание учителей,
 * но не расписание других учеников. Групповые маршруты закрыты ролями на уровне роута.
 */
export class ScheduleAccessPolicy {
  constructor(private readonly userRepository: IUserRepository) {}

  /** Персональное расписание; несуществующий id для ученика неотличим от чужого. Сбой хранилища — Result.fail. */
  async canViewUser(targetUserId: string, requester: ScheduleRequester): Promise<Result<boolean>> {
    if (canViewAnyScheduleOf(requester, targetUserId)) return Result.ok(true);
    const target = await this.userRepository.findById(targetUserId);
    if (target.isFailure) return Result.fail(target.error as string);
    return Result.ok(target.value?.role === "TEACHER");
  }
}
