import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { Rating } from "../../src/domain/entities/Rating";
import { PurgeExpiredRatingsUseCase } from "../../src/application/rating/PurgeExpiredRatingsUseCase";
import { DataRetentionWorker } from "../../src/application/audit/DataRetentionWorker";
import { Result } from "../../src/shared/Result";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00Z");

const rating = (id: string, ageDays: number, updatedAgeDays = ageDays): Rating =>
  new Rating(
    id,
    "teacher-1",
    `student-${id}`,
    8,
    new Date(NOW.getTime() - ageDays * DAY),
    "Комментарий",
    new Date(NOW.getTime() - updatedAgeDays * DAY)
  );

const remainingIds = async (repo: MockRatingRepository) =>
  (await repo.getAll()).value.map((r) => r.id).sort();

describe("PurgeExpiredRatingsUseCase", () => {
  it("удаляет отзывы старше срока хранения: 729 дней остаётся, 731 удалён", async () => {
    const repo = new MockRatingRepository([
      rating("fresh", 1),
      rating("day-729", 729),
      rating("day-731", 731),
      rating("day-1000", 1000),
    ]);
    const useCase = new PurgeExpiredRatingsUseCase(repo, { retentionDays: 730, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(2);
    expect(await remainingIds(repo)).toEqual(["day-729", "fresh"]);
  });

  it("возраст считается от создания: модерация или правка не продлевают срок", async () => {
    const repo = new MockRatingRepository([rating("moderated-yesterday", 731, 1)]);
    const useCase = new PurgeExpiredRatingsUseCase(repo, { retentionDays: 730, now: () => NOW });

    const result = await useCase.execute();

    expect(result.value).toBe(1);
    expect(await remainingIds(repo)).toEqual([]);
  });

  it("передаёт в репозиторий границу now − retentionDays", async () => {
    const repo = new MockRatingRepository([]);
    const spy = jest.spyOn(repo, "deleteOlderThan");
    const useCase = new PurgeExpiredRatingsUseCase(repo, { retentionDays: 730, now: () => NOW });

    await useCase.execute();

    expect(spy).toHaveBeenCalledWith(new Date(NOW.getTime() - 730 * DAY));
  });

  it("возвращает ошибку репозитория как Result.fail", async () => {
    const repo = new MockRatingRepository([]);
    jest.spyOn(repo, "deleteOlderThan").mockResolvedValue(Result.fail("db down"));
    const useCase = new PurgeExpiredRatingsUseCase(repo, { retentionDays: 730, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("db down");
  });

  it.each([0, -1, 1.5, NaN])("отказывается от некорректного срока %p", (days) => {
    const repo = new MockRatingRepository([]);

    expect(() => new PurgeExpiredRatingsUseCase(repo, { retentionDays: days })).toThrow();
  });

  it("работает задачей DataRetentionWorker", async () => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    const repo = new MockRatingRepository([rating("old", 800), rating("fresh", 1)]);
    const useCase = new PurgeExpiredRatingsUseCase(repo, { retentionDays: 730, now: () => NOW });
    const worker = new DataRetentionWorker([{ name: "ratings", execute: () => useCase.execute() }]);

    const report = await worker.tick();

    expect(report).toEqual({ ratings: 1 });
    expect(await remainingIds(repo)).toEqual(["fresh"]);
    jest.restoreAllMocks();
  });
});
