import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Lesson } from "../../domain/entities/Lesson";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { ScheduleCollisionGuard } from "../../domain/services/ScheduleCollisionGuard";
import { ensureTeacherExists } from "./teacherExists";

export interface SubstituteTeacherInput {
  scheduleId?: string;
  lessonId: string;
  newTeacherId: string;
  comment?: string;
}

export class SubstituteTeacherUseCase {
  constructor(
    private readonly scheduleRepo: IScheduleRepository,
    private readonly userRepo: IUserRepository,
    private readonly collisionGuard: ScheduleCollisionGuard = new ScheduleCollisionGuard()
  ) {}

  async execute(input: SubstituteTeacherInput): Promise<Result<Lesson>> {
    if (!input.lessonId || !input.newTeacherId) {
      return Result.fail("Lesson ID and new Teacher ID are required");
    }

    let schedule = input.scheduleId
      ? await this.scheduleRepo.findById(input.scheduleId)
      : undefined;

    // If schedule not found directly by scheduleId, scan all schedules
    const allRes = await this.scheduleRepo.getAll();
    if (allRes.isFailure) {
      return storageFailure("Failed to load schedules for substitution", allRes.error);
    }
    const allSchedules = allRes.value;

    if (!schedule) {
      schedule = allSchedules.find((s) =>
        s.lessons.some((l) => l.id === input.lessonId)
      );
    }

    if (!schedule) {
      return Result.fail("Schedule or lesson not found");
    }

    const lessonIndex = schedule.lessons.findIndex((l) => l.id === input.lessonId);
    if (lessonIndex === -1) {
      return Result.fail("Lesson not found in schedule");
    }

    const oldLesson = schedule.lessons[lessonIndex];

    const teacher = await ensureTeacherExists(this.userRepo, input.newTeacherId);
    if (teacher.isFailure) {
      return Result.fail(teacher.error as string);
    }

    // Check collision guard for the new substitute teacher (checking teacher availability)
    const collisionCheck = this.collisionGuard.validate({
      date: schedule.date,
      timeSlot: oldLesson.timeSlot,
      teacherId: input.newTeacherId,
      room: oldLesson.room,
      groupId: schedule.groupId,
      excludeLessonId: oldLesson.id,
      checkGroup: false,
      checkRoom: false,
      allSchedules,
    });

    if (collisionCheck.isFailure) {
      return Result.fail(collisionCheck.error || "Schedule collision detected");
    }

    const updatedHomeworkDesc = input.comment
      ? `${oldLesson.homeworkDescription ? oldLesson.homeworkDescription + " | " : ""}[Замена: ${input.comment}]`
      : oldLesson.homeworkDescription;

    const updatedLesson = new Lesson(
      oldLesson.id,
      oldLesson.subject,
      input.newTeacherId,
      oldLesson.timeSlot,
      oldLesson.room,
      oldLesson.floor,
      oldLesson.hasHomework,
      updatedHomeworkDesc
    );

    schedule.lessons[lessonIndex] = updatedLesson;
    schedule.updatedAt = new Date();

    const saveRes = await this.scheduleRepo.update(schedule);
    if (saveRes.isFailure) {
      return storageFailure("Failed to update schedule lesson", saveRes.error);
    }

    return Result.ok(updatedLesson);
  }
}
