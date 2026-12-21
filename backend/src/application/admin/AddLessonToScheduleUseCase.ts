import { randomUUID } from "crypto";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Lesson } from "../../domain/entities/Lesson";
import { TimeSlot } from "../../domain/value-objects/TimeSlot";
import { Room } from "../../domain/value-objects/Room";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { ScheduleCollisionGuard } from "../../domain/services/ScheduleCollisionGuard";
import { ensureTeacherExists } from "./teacherExists";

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
    private readonly collisionGuard: ScheduleCollisionGuard = new ScheduleCollisionGuard()
  ) {}

  async execute(input: AddLessonInput): Promise<Result<Lesson>> {
    if (!input.scheduleId) {
      return Result.fail("Schedule ID is required");
    }
    if (!input.subject || !input.teacherId) {
      return Result.fail("Subject and Teacher ID are required");
    }

    const schedule = await this.scheduleRepo.findById(input.scheduleId);
    if (!schedule) {
      return Result.fail("Schedule not found");
    }

    const timeSlotRes = TimeSlot.create(input.startTime, input.endTime);
    if (timeSlotRes.isFailure || !timeSlotRes.value) {
      return Result.fail(timeSlotRes.error || "Invalid time slot");
    }

    const floor = input.floor ?? 1;
    const roomRes = Room.create(input.roomNumber, input.building || "A", floor);
    if (roomRes.isFailure || !roomRes.value) {
      return Result.fail(roomRes.error || "Invalid room");
    }

    const teacher = await ensureTeacherExists(this.userRepo, input.teacherId);
    if (teacher.isFailure) {
      return Result.fail(teacher.error as string);
    }

    // Retrieve all schedules to check for collisions
    const allSchedulesRes = await this.scheduleRepo.getAll();
    // Без списка расписаний пересечения не проверить: урок не добавляем
    if (allSchedulesRes.isFailure) {
      return storageFailure("Failed to load schedules for collision check", allSchedulesRes.error);
    }

    // Check collision guard
    const collisionCheck = this.collisionGuard.validate({
      date: schedule.date,
      timeSlot: timeSlotRes.value,
      teacherId: input.teacherId,
      room: roomRes.value,
      groupId: schedule.groupId,
      allSchedules: allSchedulesRes.value,
    });

    if (collisionCheck.isFailure) {
      return Result.fail(collisionCheck.error || "Schedule collision detected");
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

    schedule.lessons.push(lesson);
    schedule.updatedAt = new Date();

    const saveRes = await this.scheduleRepo.update(schedule);
    if (saveRes.isFailure) {
      return storageFailure("Failed to save lesson to schedule", saveRes.error);
    }

    return Result.ok(lesson);
  }
}
