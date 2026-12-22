import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { Viewer, applyContactVisibility, isPrivilegedViewer } from "./contactVisibility";
import { canViewAnyScheduleOf } from "../schedule/scheduleAccessPolicy";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { Lesson } from "../../domain/entities/Lesson";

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
  hasHomework: boolean;
  homeworkDescription?: string;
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

function toLessonProfile(lesson: Lesson): LessonProfileDTO {
  return {
    id: lesson.id,
    subject: lesson.subject,
    teacherId: lesson.teacherId,
    teacherName: lesson.teacherName,
    startTime: lesson.timeSlot.startTime,
    endTime: lesson.timeSlot.endTime,
    room: lesson.room.number,
    floor: lesson.room.floor,
    hasHomework: lesson.hasHomework,
    homeworkDescription: lesson.homeworkDescription,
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
          // Normalise group name (e.g. "10-А" -> "10A" or match directly)
          const normGroup = user.groupName.replace("-", "").toUpperCase();
          const scheduleResult = await this.scheduleRepository.getScheduleByDate(normGroup, targetDate);
          
          if (scheduleResult.isSuccess && scheduleResult.value) {
            todayLessons = scheduleResult.value.lessons.map(toLessonProfile);
          } else {
            // Персональное расписание ученика — только ему, учителям и администрации (VIS-01)
            const userSchedResult = await this.scheduleRepository.getScheduleByUserId(user.id, targetDate);
            if (userSchedResult.isSuccess && userSchedResult.value) {
              todayLessons = userSchedResult.value.lessons.map(toLessonProfile);
            }
          }
        } else if (user.isTeacher()) {
          const lessonsResult = await this.scheduleRepository.getLessonsByTeacher(user.id, targetDate);
          if (lessonsResult.isSuccess) {
            todayLessons = lessonsResult.value.map((l) => ({
              ...toLessonProfile(l),
              teacherName: l.teacherName || `${user.lastName} ${user.firstName}`,
            }));
          }
        }
      } catch (err) {
        // If schedule fetch fails, return empty lessons without crashing profile
        console.warn("Could not load user schedule for profile:", err);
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
}
