import { ScheduleService } from "../../domain/services/ScheduleService";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";

export const SCHEDULE_FORBIDDEN = "You cannot view this user's schedule";

export interface ScheduleRequester {
  userId: string;
  role: Role;
}

/** Роли, которым доступно персональное расписание любого пользователя (VIS-01). */
const UNRESTRICTED_ROLES: readonly Role[] = ["TEACHER", "ADMIN", "SUPERADMIN"];

export class GetScheduleByUserIdUseCase {
  constructor(
    private readonly scheduleService: ScheduleService,
    private readonly userRepository: IUserRepository
  ) {}

  public async execute(userId: string, date: Date, requester: ScheduleRequester): Promise<Result<Schedule | null>> {
    const allowed = await this.canView(userId, requester);
    if (!allowed) {
      return Result.fail(SCHEDULE_FORBIDDEN);
    }
    return this.scheduleService.getScheduleByUserId(userId, date);
  }

  /**
   * Ученик видит своё расписание и расписание учителей, но не других учеников.
   * Несуществующий id для ученика неотличим от чужого (403), чтобы нельзя было перебирать пользователей.
   */
  private async canView(targetUserId: string, requester: ScheduleRequester): Promise<boolean> {
    if (requester.userId === targetUserId || UNRESTRICTED_ROLES.includes(requester.role)) {
      return true;
    }
    const target = await this.userRepository.findById(targetUserId);
    return target.isSuccess && target.value?.role === "TEACHER";
  }
}
