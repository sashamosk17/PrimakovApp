import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { Rating, RatingStatus } from "../../src/domain/entities/Rating";
import { RATING_CONFLICT, RATING_NOT_FOUND } from "../../src/domain/repositories/IRatingRepository";

const CREATED = new Date("2026-10-01T10:00:00Z");

interface RatingOverrides {
  userId?: string;
  value?: number;
  createdAt?: Date;
  comment?: string;
  version?: number;
  status?: RatingStatus;
}

const rating = (id: string, o: RatingOverrides = {}): Rating =>
  new Rating(
    id,
    "teacher-1",
    o.userId ?? "student-1",
    o.value ?? 4,
    o.createdAt ?? CREATED,
    o.comment ?? "Отзыв",
    undefined,
    o.version ?? 0,
    undefined,
    o.status,
  );

describe("MockRatingRepository ведёт себя как Postgres (BE-117)", () => {
  it("delete неизвестного отзыва — ошибка, остальные не тронуты", async () => {
    const repo = new MockRatingRepository([rating("r1")]);

    expect((await repo.delete("unknown")).error).toBe(RATING_NOT_FOUND);
    expect((await repo.getAll()).value).toHaveLength(1);
  });

  it("update неизвестного отзыва — ошибка", async () => {
    const repo = new MockRatingRepository([]);

    expect((await repo.update(rating("unknown"))).error).toBe(RATING_CONFLICT);
  });

  it("update с устаревшей версией не перезаписывает отзыв", async () => {
    const repo = new MockRatingRepository([rating("r1", { version: 2 })]);

    const result = await repo.update(rating("r1", { version: 1, value: 1 }));

    expect(result.error).toBe(RATING_CONFLICT);
    expect((await repo.getById("r1")).value?.value).toBe(4);
  });

  it("update увеличивает версию", async () => {
    const repo = new MockRatingRepository([rating("r1")]);

    expect((await repo.update(rating("r1", { value: 2 }))).isSuccess).toBe(true);

    expect((await repo.getById("r1")).value).toMatchObject({ value: 2, version: 1 });
  });

  it("повторная оценка обновляет отзыв, сохраняя id, дату создания и статус", async () => {
    const repo = new MockRatingRepository([rating("r1", { status: "HIDDEN" })]);
    const later = new Date("2026-10-05T10:00:00Z");

    const saved = await repo.save(rating("r2", { value: 1, comment: "Передумал", createdAt: later }));

    const all = (await repo.getAll()).value;
    expect(all).toHaveLength(1);
    expect(saved.value).toEqual(all[0]);
    expect(all[0]).toMatchObject({
      id: "r1", value: 1, comment: "Передумал", version: 1, status: "HIDDEN", createdAt: CREATED, updatedAt: later,
    });
  });

  it("изменение прочитанного отзыва без update не меняет хранилище", async () => {
    const repo = new MockRatingRepository([rating("r1")]);

    (await repo.getById("r1")).value?.moderate("HIDDEN");

    expect((await repo.getById("r1")).value?.status).toBe("APPROVED");
  });

  it("списки отдают свежие отзывы первыми", async () => {
    const repo = new MockRatingRepository([
      rating("old", { userId: "s1" }),
      rating("new", { userId: "s2", createdAt: new Date("2026-10-02T10:00:00Z") }),
    ]);

    expect((await repo.getAll()).value.map((r) => r.id)).toEqual(["new", "old"]);
    expect((await repo.getByTeacher("teacher-1")).value.map((r) => r.id)).toEqual(["new", "old"]);
  });
});
