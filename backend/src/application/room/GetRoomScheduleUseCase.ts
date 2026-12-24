import { IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { IScheduleRepository, RoomLesson } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey } from "../../shared/utils/moscowTime";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";
import { canViewAllGroups } from "../schedule/scheduleAccessPolicy";

/** Нет такого кабинета, отключён или не виден этой роли: ответ одинаковый. */
export const ROOM_NOT_FOUND = "Room not found";

export interface RoomScheduleViewer extends MapViewer {
  userId: string;
}

export interface RoomScheduleDay {
  date: string;
  /** false — расписания на этот день нет вовсе; пустой день и отсутствие данных — не одно и то же. */
  hasSchedule: boolean;
  lessons: RoomLesson[];
}

export interface RoomSchedule {
  roomId: string;
  /** own — только занятия класса ученика: по ним нельзя судить, свободен ли кабинет. */
  scope: "own" | "all";
  days: RoomScheduleDay[];
}

/** Занятия в кабинете за несколько дней. Права те же, что у расписания: ученик видит только свой класс. */
export class GetRoomScheduleUseCase {
  constructor(
    private readonly rooms: IRoomRepository,
    private readonly schedules: IScheduleRepository,
    private readonly users: IUserRepository
  ) {}

  async execute(roomId: string, from: string, to: string, viewer: RoomScheduleViewer): Promise<Result<RoomSchedule>> {
    const found = await this.rooms.getById(roomId);
    if (found.isFailure) return storageFailure("Failed to get room", found.error);
    const room = found.value;
    if (!room || !room.isActive || !isRoomVisible(room, viewer)) return Result.fail(ROOM_NOT_FOUND);

    const scope = canViewAllGroups(viewer.role) ? "all" : "own";
    let groupId: string | undefined;
    if (scope === "own") {
      const user = await this.users.findById(viewer.userId);
      if (user.isFailure) return storageFailure("Failed to get user group", user.error);
      groupId = user.value?.groupName || undefined;
      if (!groupId) return Result.ok({ roomId, scope, days: daysOf(from, to, [], []) });
    }
    const result = await this.schedules.getRoomLessons(room, from, to, groupId);
    if (result.isFailure) return storageFailure("Failed to get room lessons", result.error);
    return Result.ok({ roomId, scope, days: daysOf(from, to, result.value.scheduledDates, result.value.lessons) });
  }
}

function daysOf(from: string, to: string, scheduledDates: readonly string[], lessons: readonly RoomLesson[]): RoomScheduleDay[] {
  const days: RoomScheduleDay[] = [];
  for (let date = from; date <= to; date = addDaysToDateKey(date, 1)) {
    days.push({ date, hasSchedule: scheduledDates.includes(date), lessons: lessons.filter((lesson) => lesson.date === date) });
  }
  return days;
}
