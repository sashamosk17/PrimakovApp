import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Lesson } from "../../domain/entities/Lesson";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { ScheduleCollisionGuard } from "../../domain/services/ScheduleCollisionGuard";
import { ensureActiveTeacher } from "./teacherExists";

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

    const teacher = await ensureActiveTeacher(this.userRepo, input.newTeacherId);
    if (teacher.isFailure) {
      return Result.fail(teacher.error as string);
    }

    // Урок и расписания даты читаются под блокировкой: параллельная правка не теряется (BE-169)
    return this.scheduleRepo.substituteTeacher(input.lessonId, input.scheduleId, (lesson, schedule, sameDay) =>
      this.substitute(input, lesson, schedule, sameDay)
    );
  }

  private substitute(
    input: SubstituteTeacherInput,
    oldLesson: Lesson,
    schedule: Schedule,
    sameDay: Schedule[]
  ): Result<Lesson> {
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
      allSchedules: sameDay,
    });

    if (collisionCheck.isFailure) {
      return Result.fail(collisionCheck.error || "Schedule collision detected");
    }

    const updatedHomeworkDesc = input.comment
      ? `${oldLesson.homeworkDescription ? oldLesson.homeworkDescription + " | " : ""}[Замена: ${input.comment}]`
      : oldLesson.homeworkDescription;

    return Result.ok(
      new Lesson(
        oldLesson.id,
        oldLesson.subject,
        input.newTeacherId,
        oldLesson.timeSlot,
        oldLesson.room,
        oldLesson.floor,
        oldLesson.hasHomework,
        updatedHomeworkDesc
      )
    );
  }
}
