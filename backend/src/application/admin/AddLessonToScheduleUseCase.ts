import { randomUUID } from "crypto";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Lesson } from "../../domain/entities/Lesson";
import { TimeSlot } from "../../domain/value-objects/TimeSlot";
import { Room } from "../../domain/value-objects/Room";
import { Result } from "../../shared/Result";
import { ScheduleCollisionGuard } from "../../domain/services/ScheduleCollisionGuard";
import { AutoHomeworkSyncUseCase } from "../schedule/AutoHomeworkSyncUseCase";
import { ensureActiveTeacher } from "./teacherExists";

export interface AddLessonInput {
  scheduleId: string;
  subject: string;
  teacherId: string;
  startTime: string;
  endTime: string;
  roomNumber: string;
  building?: string;
  floor?: number;
  hasHomework?: boolean;
  homeworkDescription?: string;
}

export class AddLessonToScheduleUseCase {
  constructor(
    private readonly scheduleRepo: IScheduleRepository,
    private readonly userRepo: IUserRepository,
    private readonly collisionGuard: ScheduleCollisionGuard = new ScheduleCollisionGuard(),
    private readonly homeworkSync?: AutoHomeworkSyncUseCase
  ) {}

  async execute(input: AddLessonInput): Promise<Result<Lesson>> {
    if (!input.scheduleId) {
      return Result.fail("Schedule ID is required");
    }
    if (!input.subject || !input.teacherId) {
      return Result.fail("Subject and Teacher ID are required");
    }

    const timeSlotRes = TimeSlot.create(input.startTime, input.endTime);
    if (timeSlotRes.isFailure || !timeSlotRes.value) {
      return Result.fail(timeSlotRes.error || "Invalid time slot");
    }
    // Проверка здесь, а не в TimeSlot: старые строки с таким временем должны читаться (BE-212)
    if (timeSlotRes.value.durationMinutes() <= 0) {
      return Result.fail("Lesson end time must be after start time");
    }

    const floor = input.floor ?? 1;
    const roomRes = Room.create(input.roomNumber, input.building || "A", floor);
    if (roomRes.isFailure || !roomRes.value) {
      return Result.fail(roomRes.error || "Invalid room");
    }

    const teacher = await ensureActiveTeacher(this.userRepo, input.teacherId);
    if (teacher.isFailure) {
      return Result.fail(teacher.error as string);
    }

    const lesson = new Lesson(
      randomUUID(),
      input.subject,
      input.teacherId,
      timeSlotRes.value,
      roomRes.value,
      floor,
      input.hasHomework ?? false,
      input.homeworkDescription
    );

    // Пересечения проверяются по свежим расписаниям даты в той же транзакции, что и вставка (BE-169)
    const added = await this.scheduleRepo.addLesson(input.scheduleId, lesson, (schedule, sameDay) =>
      this.collisionGuard.validate({
        date: schedule.date,
        timeSlot: lesson.timeSlot,
        teacherId: lesson.teacherId,
        room: lesson.room,
        groupId: schedule.groupId,
        allSchedules: sameDay,
      })
    );
    if (added.isFailure) return Result.fail(added.error as string);

    // Урок уже сохранён: сбой синхронизации остаётся в логе и ответ не меняет (BE-153)
    if (lesson.homeworkDescription?.trim()) await this.homeworkSync?.execute(lesson.id);
    // Новый урок мог стать сроком предыдущего ДЗ (BE-256)
    await this.homeworkSync?.resyncPrevious(input.scheduleId, lesson.subject);
    return Result.ok(lesson);
  }
}
