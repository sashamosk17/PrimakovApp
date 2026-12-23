import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Lesson } from "../../domain/entities/Lesson";
import { Schedule } from "../../domain/entities/Schedule";
import { Result } from "../../shared/Result";
import { ScheduleCollisionGuard } from "../../domain/services/ScheduleCollisionGuard";
import { NotifySubstitutionUseCase, SubstitutionEvent } from "../notification/NotifySubstitutionUseCase";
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
    private readonly collisionGuard: ScheduleCollisionGuard = new ScheduleCollisionGuard(),
    private readonly notifySubstitution?: NotifySubstitutionUseCase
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
    let event: SubstitutionEvent | undefined;
    const saved = await this.scheduleRepo.substituteTeacher(input.lessonId, input.scheduleId, (lesson, schedule, sameDay) => {
      const substituted = this.substitute(input, lesson, schedule, sameDay);
      // Тот же учитель — повтор запроса или правка комментария, уведомлять не о чем
      if (substituted.isSuccess && lesson.teacherId.toLowerCase() !== input.newTeacherId.toLowerCase()) {
        event = { lesson: substituted.value, previousTeacherId: lesson.teacherId, groupId: schedule.groupId, date: schedule.date };
      }
      return substituted;
    });
    // После записи: сбой уведомления замену не отменяет (BE-176)
    if (saved.isSuccess && event) await this.notifySubstitution?.execute(event);
    return saved;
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

    return Result.ok(
      new Lesson(
        oldLesson.id,
        oldLesson.subject,
        input.newTeacherId,
        oldLesson.timeSlot,
        oldLesson.room,
        oldLesson.floor,
        oldLesson.hasHomework,
        oldLesson.homeworkDescription,
        undefined,
        // Без комментария прежний убирается: он относился к прошлой замене (BE-213)
        input.comment?.trim() || undefined
      )
    );
  }
}
