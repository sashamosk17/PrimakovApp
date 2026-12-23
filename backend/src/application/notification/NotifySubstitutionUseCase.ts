import { Lesson } from "../../domain/entities/Lesson";
import { NewUserNotification } from "../../domain/entities/UserNotification";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { storageFailure } from "../../shared/storageFailure";
import { formatDateKey, utcDateKey } from "../../shared/utils/moscowTime";
import { CreateNotificationsUseCase } from "./CreateNotificationsUseCase";

export interface SubstitutionEvent {
  /** Урок уже с новым учителем. */
  lesson: Lesson;
  groupId: string;
  date: Date;
}

/** Замена учителя: уведомления ученикам класса и новому учителю (BE-176). */
export class NotifySubstitutionUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly createNotifications: CreateNotificationsUseCase
  ) {}

  /** Не бросает: замена уже сохранена, сбой остаётся в логе. */
  public async execute(event: SubstitutionEvent): Promise<void> {
    const operation = `Failed to notify about substitution in lesson ${event.lesson.id}`;
    try {
      const students = await this.userRepo.findClassStudentIds(event.groupId);
      // Новый учитель должен узнать о замене, даже если класс не прочитался
      if (students.isFailure) storageFailure(operation, students.error);
      const studentIds = students.isSuccess ? students.value : [];
      await this.createNotifications.execute([
        ...studentIds.map((userId) => studentNotification(userId, event)),
        teacherNotification(event),
      ]);
    } catch (error) {
      storageFailure(operation, error);
    }
  }
}

/** Имя учителя и комментарий к замене не пишем: имя есть в расписании, комментарий ученикам не показывают. */
function studentNotification(userId: string, { lesson, date }: SubstitutionEvent): NewUserNotification {
  const day = utcDateKey(date);
  const { startTime } = lesson.timeSlot;
  return {
    userId,
    type: "SCHEDULE_CHANGE",
    title: "Замена в расписании",
    body: `Урок «${lesson.subject}» ${formatDateKey(day)} в ${startTime} проведёт другой учитель.`,
    data: { lessonId: lesson.id, subject: lesson.subject, date: day, startTime, room: lesson.room.number },
  };
}

function teacherNotification({ lesson, groupId, date }: SubstitutionEvent): NewUserNotification {
  const day = utcDateKey(date);
  const { startTime } = lesson.timeSlot;
  const room = lesson.room.number;
  return {
    userId: lesson.teacherId,
    type: "SCHEDULE_CHANGE",
    title: "Вам назначена замена",
    body: `Урок «${lesson.subject}», класс ${groupId}: ${formatDateKey(day)} в ${startTime}, каб. ${room}.`,
    data: { lessonId: lesson.id, subject: lesson.subject, date: day, startTime, room, groupName: groupId },
  };
}
