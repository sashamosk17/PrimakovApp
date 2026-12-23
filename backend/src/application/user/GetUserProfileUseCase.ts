import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { Viewer, applyContactVisibility, isPrivilegedViewer } from "./contactVisibility";
import { canViewAnyScheduleOf, canViewHomework, canViewSubstitutionComment } from "../schedule/scheduleAccessPolicy";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { Lesson } from "../../domain/entities/Lesson";
import { Schedule } from "../../domain/entities/Schedule";
import { describeError } from "../../shared/describeError";

export const USER_NOT_FOUND = "Пользователь не найден (User not found)";

export interface GetUserProfileInput {
  targetUserId: string;
  viewer: Viewer;
  date?: string;
}

export interface LessonProfileDTO {
  id: string;
  subject: string;
  teacherId: string;
  teacherName?: string;
  startTime: string;
  endTime: string;
  room: string;
  floor: number;
  /** ДЗ — всем, кроме STAFF (BE-96). */
  hasHomework?: boolean;
  homeworkDescription?: string;
  /** Только учителям и администрации (BE-213). */
  substitutionComment?: string;
}

export interface UserProfileDTO {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  avatarUrl?: string;
  groupName?: string;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  vkId?: string;
  createdAt: string;
  updatedAt: string;
  todayLessons: LessonProfileDTO[];
}

function toLessonProfile(lesson: Lesson, viewer: Viewer): LessonProfileDTO {
  return {
    id: lesson.id,
    subject: lesson.subject,
    teacherId: lesson.teacherId,
    teacherName: lesson.teacherName,
    startTime: lesson.timeSlot.startTime,
    endTime: lesson.timeSlot.endTime,
    room: lesson.room.number,
    floor: lesson.room.floor,
    ...(canViewHomework(viewer.role) && {
      hasHomework: lesson.hasHomework,
      homeworkDescription: lesson.homeworkDescription,
    }),
    ...(canViewSubstitutionComment(viewer.role) && { substitutionComment: lesson.substitutionComment }),
  };
}

export class GetUserProfileUseCase {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly scheduleRepository: IScheduleRepository
  ) {}

  /** Профиль пользователя; личные контакты — только самому пользователю и администрации (VIS-01). */
  public async execute(input: GetUserProfileInput): Promise<Result<UserProfileDTO>> {
    try {
      if (!input.targetUserId) {
        return Result.fail("User ID is required");
      }

      const userResult = await this.userRepository.findById(input.targetUserId);
      if (userResult.isFailure) {
        return storageFailure("Failed to load user profile", userResult.error);
      }
      const user = userResult.value;
      // Деактивированных пользователей видит только администрация (в справочнике их тоже нет)
      if (!user || (!user.isActive && !isPrivilegedViewer(input.viewer))) {
        return Result.fail(USER_NOT_FOUND);
      }
      // Без даты — сегодня по Москве: после полуночи МСК день по UTC ещё вчерашний
      const targetDate = new Date(input.date || moscowDateKey(new Date()));

      // Retrieve lessons for this user on the target date
      let todayLessons: LessonProfileDTO[] = [];

      try {
        if (user.isStudent() && !canViewAnyScheduleOf(input.viewer, user.id)) {
          // Уроки чужого ученика не раскрываются: групповой поиск может вернуть персональное расписание (VIS-01)
          todayLessons = [];
        } else if (user.isStudent() && user.groupName) {
          const schedule = await this.findStudentSchedule(user.id, user.groupName, targetDate);
          todayLessons = (schedule?.lessons ?? []).map((l) => toLessonProfile(l, input.viewer));
        } else if (user.isTeacher()) {
          const lessonsResult = await this.scheduleRepository.getLessonsByTeacher(user.id, targetDate);
          if (lessonsResult.isSuccess) {
            todayLessons = lessonsResult.value.map((l) => ({
              ...toLessonProfile(l, input.viewer),
              teacherName: l.teacherName || `${user.lastName} ${user.firstName}`,
            }));
          }
        }
      } catch (err) {
        // If schedule fetch fails, return empty lessons without crashing profile
        console.warn("Could not load user schedule for profile:", describeError(err));
      }

      const profile: UserProfileDTO = {
        id: user.id,
        email: user.email.value,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: `${user.lastName} ${user.firstName}`,
        role: user.role,
        isActive: user.isActive,
        avatarUrl: user.avatarUrl,
        groupName: user.groupName,
        birthDate: user.birthDate,
        phone: user.phone,
        telegram: user.telegram,
        vkId: user.vkId,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        todayLessons,
      };

      return Result.ok(applyContactVisibility(profile, input.viewer, user.id) as UserProfileDTO);
    } catch (error) {
      return storageFailure("Error in GetUserProfileUseCase", error);
    }
  }

  /** Класс ровно как в профиле («10-А»), затем без дефиса («10А»), затем поиск по id. Доступ проверяет вызывающий. */
  private async findStudentSchedule(userId: string, groupName: string, date: Date): Promise<Schedule | null> {
    const spellings = new Set([groupName, groupName.replace("-", "").toUpperCase()]);
    for (const groupId of spellings) {
      const found = await this.scheduleRepository.getScheduleByDate(groupId, date);
      if (found.isSuccess && found.value) return found.value;
    }
    const byUser = await this.scheduleRepository.getScheduleByUserId(userId, date);
    return byUser.isSuccess ? byUser.value : null;
  }
}
