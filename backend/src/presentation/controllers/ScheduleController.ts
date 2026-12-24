import { Response, NextFunction } from "express";
import { GetScheduleUseCase } from "../../application/schedule/GetScheduleUseCase";
import { GetScheduleByDateUseCase } from "../../application/schedule/GetScheduleByDateUseCase";
import { GetScheduleByUserIdUseCase } from "../../application/schedule/GetScheduleByUserIdUseCase";
import { ResolveLessonRoomsUseCase } from "../../application/schedule/ResolveLessonRoomsUseCase";
import { SCHEDULE_FORBIDDEN, ScheduleRequester, canViewHomework, canViewSubstitutionComment } from "../../application/schedule/scheduleAccessPolicy";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { AuthenticatedRequest } from "../types";
import { Schedule } from "../../domain/entities/Schedule";
import { RoomRef } from "../../domain/repositories/IRoomRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { respondWithError } from "./respondWithError";

interface LessonRooms {
  resolve: ResolveLessonRoomsUseCase;
  demoMode: boolean;
}

/** Связь с планом — дополнение: её сбой записан в лог и не мешает отдать расписание. */
async function findRoomIds(schedule: Schedule, rooms: LessonRooms | undefined, role: Role): Promise<(ref: RoomRef) => string | undefined> {
  const refs = schedule.lessons.map(({ room }) => ({ building: room.building, number: room.number }));
  const result = await rooms?.resolve.execute(refs, { role, demoMode: rooms.demoMode });
  return result?.isSuccess ? result.value : () => undefined;
}

async function serializeSchedule(schedule: Schedule | null, userRepository: IUserRepository, viewerRole: Role, rooms?: LessonRooms) {
  if (!schedule) return null;

  // Получаем всех учителей для уроков
  // Пустой teacherId — урок без учителя (учётка стёрта, BE-69)
  const teacherIds = [...new Set(schedule.lessons.map(l => l.teacherId).filter(Boolean))];
  const teachersMap = new Map<string, { firstName: string; lastName: string }>();

  for (const teacherId of teacherIds) {
    const result = await userRepository.findById(teacherId);
    if (result.isSuccess && result.value) {
      teachersMap.set(teacherId, {
        firstName: result.value.firstName,
        lastName: result.value.lastName,
      });
    }
  }

  const roomIdOf = await findRoomIds(schedule, rooms, viewerRole);

  return {
    id: schedule.id,
    groupId: schedule.groupId,
    date: schedule.date.toISOString().split("T")[0],
    lessons: schedule.lessons.map((lesson) => {
      const teacher = teachersMap.get(lesson.teacherId);
      const roomId = roomIdOf(lesson.room);
      return {
        id: lesson.id,
        subject: lesson.subject,
        teacherId: lesson.teacherId,
        teacherName: teacher ? `${teacher.firstName} ${teacher.lastName}` : undefined,
        startTime: lesson.timeSlot.startTime,
        endTime: lesson.timeSlot.endTime,
        room: lesson.room.number,
        building: lesson.room.building,
        floor: lesson.floor,
        ...(roomId && { roomId }),
        ...(canViewHomework(viewerRole) && {
          hasHomework: lesson.hasHomework,
          homeworkDescription: lesson.homeworkDescription,
        }),
        ...(canViewSubstitutionComment(viewerRole) && { substitutionComment: lesson.substitutionComment }),
      };
    }),
  };
}

export class ScheduleController {
  constructor(
    private readonly getScheduleUseCase: GetScheduleUseCase,
    private readonly getScheduleByDateUseCase: GetScheduleByDateUseCase,
    private readonly getScheduleByUserIdUseCase: GetScheduleByUserIdUseCase,
    private readonly userRepository: IUserRepository,
    private readonly lessonRooms?: LessonRooms
  ) {}

  public getSchedule = (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
    this.respond(req, res, next, this.getScheduleUseCase.execute(req.params.groupId));

  public getScheduleByDate = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Дата проверена схемой параметров в scheduleRoutes
    const date = new Date(req.params.date);
    return this.respond(req, res, next, this.getScheduleByDateUseCase.execute(req.params.groupId, date));
  };

  public getScheduleByUserId = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Дата проверена схемой параметров в scheduleRoutes
    const date = new Date(req.params.date);
    return this.respond(req, res, next, this.getScheduleByUserIdUseCase.execute(req.params.userId, date, requesterOf(req)));
  };

  private async respond(req: AuthenticatedRequest, res: Response, next: NextFunction, pending: Promise<Result<Schedule | null>>) {
    try {
      const result = await pending;
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === SCHEDULE_FORBIDDEN ? 403 : 400);
      }
      const serialized = await serializeSchedule(result.value, this.userRepository, requesterOf(req).role, this.lessonRooms);
      return res.json({ status: "success", data: serialized });
    } catch (error) {
      return next(error);
    }
  }
}

/** Роуты расписания стоят за authMiddleware, поэтому req.user определён. */
function requesterOf(req: AuthenticatedRequest): ScheduleRequester {
  return { userId: req.user!.userId, role: req.user!.role };
}
