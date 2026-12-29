import {
  DEADLINE_NOT_FOUND,
  HomeworkPlan,
  HomeworkSyncCounts,
  IDeadlineRepository,
} from "../../../domain/repositories/IDeadlineRepository";
import { IScheduleRepository } from "../../../domain/repositories/IScheduleRepository";
import { IUserRepository } from "../../../domain/repositories/IUserRepository";
import { Deadline } from "../../../domain/entities/Deadline";
import { Result } from "../../../shared/Result";
import { DeadlineStatus } from "../../../domain/value-objects/DeadlineStatus";
import { utcDateKey } from "../../../shared/utils/moscowTime";
import { randomUUID } from "crypto";
import { normalizeName as normalized } from "../normalizedName";

/** Уроки и ученики для `syncLessonHomework`: в Postgres они читаются из той же БД. */
export interface HomeworkSources {
  schedules: Pick<IScheduleRepository, "getAll">;
  users: Pick<IUserRepository, "findByRole">;
}

export class MockDeadlineRepository implements IDeadlineRepository {
  private deadlines: Deadline[] = [];
  /** id дедлайна → id урока (колонка source_lesson_id). */
  private readonly sourceLessons = new Map<string, string>();

  constructor(private readonly homeworkSources?: HomeworkSources) {
    this.initializeMockData();
  }

  private initializeMockData() {
    const today = new Date();
    const subjects = ["Математика", "Русский язык", "История", "Физика", "Химия", "Литература"];
    const defaultUserId = "user-1";

    const mockDeadlines = [
      {
        id: randomUUID(),
        title: "Реферат по истории",
        description: "Написать реферат про Французскую революцию",
        dueDate: new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.PENDING,
        subject: subjects[2],
      },
      {
        id: randomUUID(),
        title: "Задачи по математике",
        description: "Решить задачи с параграфа 5.3",
        dueDate: new Date(today.getTime() + 1 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.PENDING,
        subject: subjects[0],
      },
      {
        id: randomUUID(),
        title: "Проект по физике",
        description: "Провести эксперимент и написать отчет",
        dueDate: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.PENDING,
        subject: subjects[3],
      },
      {
        id: randomUUID(),
        title: "Сочинение на русском",
        description: "Написать сочинение на тему 'Моя семья'",
        dueDate: new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.PENDING,
        subject: subjects[1],
      },
      {
        id: randomUUID(),
        title: "Практическая работа по химии",
        description: "Провести опыт и оформить результаты",
        dueDate: new Date(today.getTime() + 5 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.PENDING,
        subject: subjects[4],
      },
      {
        id: randomUUID(),
        title: "Анализ стихотворения",
        description: "Проанализировать произведение Пушкина",
        dueDate: new Date(today.getTime() + 4 * 24 * 60 * 60 * 1000),
        userId: defaultUserId,
        status: DeadlineStatus.COMPLETED,
        subject: subjects[5],
      },
    ];

    mockDeadlines.forEach((data) => {
      const deadline = new Deadline(
        data.id,
        data.title,
        data.description,
        data.dueDate,
        data.userId,
        data.status,
        today,
        data.status === DeadlineStatus.COMPLETED ? today : undefined,
        undefined,
        data.subject
      );
      this.deadlines.push(deadline);
    });
  }

  async getByUser(userId: string): Promise<Result<Deadline[]>> {
    return Result.ok(this.deadlines.filter((d) => d.userId === userId));
  }

  async getPendingDeadlines(): Promise<Result<Deadline[]>> {
    return Result.ok(this.deadlines.filter((d) => d.status === DeadlineStatus.PENDING));
  }

  async findById(id: string): Promise<Deadline | undefined> {
    return this.deadlines.find((d) => d.id === id);
  }

  async save(deadline: Deadline): Promise<Result<void>> {
    this.deadlines.push(deadline);
    return Result.ok();
  }

  async updateStatus(deadline: Deadline): Promise<Result<void>> {
    const stored = this.deadlines.find((d) => d.id === deadline.id && d.userId === deadline.userId);
    if (!stored) return Result.fail(DEADLINE_NOT_FOUND);
    const { status, completedAt, updatedAt } = deadline;
    Object.assign(stored, { status, completedAt, updatedAt });
    return Result.ok();
  }

  async findPreviousHomeworkLessonIds(scheduleId: string, subject: string): Promise<Result<string[]>> {
    const schedules = (await this.homeworkSources?.schedules.getAll())?.value ?? [];
    const changed = schedules.find((s) => s.id === scheduleId);
    if (!changed) return Result.ok([]);
    const previous = schedules
      .filter((s) => normalized(s.groupId) === normalized(changed.groupId) && utcDateKey(s.date) < utcDateKey(changed.date))
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .map((s) => s.lessons.filter((l) => normalized(l.subject) === normalized(subject)))
      .find((lessons) => lessons.length > 0);
    const pending = new Set(
      this.deadlines.filter((d) => d.status !== DeadlineStatus.COMPLETED).map((d) => this.sourceLessons.get(d.id))
    );
    return Result.ok((previous ?? []).map((l) => l.id).filter((id) => pending.has(id)));
  }

  async syncLessonHomework(lessonId: string, plan: HomeworkPlan): Promise<Result<HomeworkSyncCounts>> {
    const counts = { created: 0, updated: 0, removed: 0 };
    const [schedules, students] = await Promise.all([
      this.homeworkSources?.schedules.getAll(),
      this.homeworkSources?.users.findByRole("STUDENT"),
    ]);
    if (!schedules?.isSuccess || !students?.isSuccess) return Result.fail("Failed to read lesson homework");

    // Дальше без await: запись неделима, как транзакция в Postgres
    const schedule = schedules.value.find((s) => s.lessons.some((l) => l.id === lessonId));
    const lesson = schedule?.lessons.find((l) => l.id === lessonId);
    if (!schedule || !lesson) return Result.ok(counts);

    const group = normalized(schedule.groupId);
    const lessonDay = utcDateKey(schedule.date);
    const [nextLesson] = schedules.value
      .filter((s) => normalized(s.groupId) === group && utcDateKey(s.date) > lessonDay)
      .flatMap((s) => s.lessons
        .filter((l) => normalized(l.subject) === normalized(lesson.subject))
        .map((l) => ({ day: utcDateKey(s.date), startTime: l.timeSlot.startTime })))
      .sort((a, b) => `${a.day} ${a.startTime}`.localeCompare(`${b.day} ${b.startTime}`));
    const planned = plan({ subject: lesson.subject, description: lesson.homeworkDescription ?? "", lessonDay, nextLesson });

    const ofLesson = this.deadlines.filter((d) => this.sourceLessons.get(d.id) === lessonId);
    if (!planned) {
      const removed = ofLesson.filter((d) => d.status !== DeadlineStatus.COMPLETED);
      this.deadlines = this.deadlines.filter((d) => !removed.includes(d));
      return Result.ok({ ...counts, removed: removed.length });
    }
    for (const student of students.value) {
      if (!group || !student.isActive || normalized(student.groupName) !== group) continue;
      const existing = ofLesson.find((d) => d.userId === student.id);
      if (!existing) {
        const { title, description, dueDate, subject } = planned;
        const deadline = new Deadline(
          randomUUID(), title, description, dueDate, student.id, DeadlineStatus.PENDING, new Date(), undefined, undefined, subject
        );
        this.deadlines.push(deadline);
        this.sourceLessons.set(deadline.id, lessonId);
        counts.created++;
      } else if (
        existing.status !== DeadlineStatus.COMPLETED &&
        (existing.title !== planned.title || existing.description !== planned.description ||
          existing.subject !== planned.subject || existing.dueDate?.getTime() !== planned.dueDate.getTime())
      ) {
        Object.assign(existing, planned, { updatedAt: new Date() });
        counts.updated++;
      }
    }
    return Result.ok(counts);
  }
}
