import { AdminGetDashboardStatsUseCase } from "../../src/application/admin/AdminGetDashboardStatsUseCase";
import { Rating, RatingStatus } from "../../src/domain/entities/Rating";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

// BE-116: CSI считается по тем же отзывам, что и рейтинг учителя, — только по одобренным.

const CREATED_AT = new Date("2026-10-01T10:00:00Z");

const rating = (id: string, value: number, status: RatingStatus) =>
  new Rating(id, "teacher-1", `student-${id}`, value, CREATED_AT, "", CREATED_AT, 1, undefined, status);

async function csiOf(ratings: Rating[]): Promise<number | null> {
  const result = await new AdminGetDashboardStatsUseCase(
    new MockUserRepository(),
    new MockRequestRepository(),
    new MockRatingRepository(ratings),
  ).execute();
  return result.value.metrics.csiIndex;
}

describe("CSI на дашборде (BE-116)", () => {
  it("скрытые и ожидающие модерации отзывы не влияют на CSI", async () => {
    const csi = await csiOf([
      rating("a", 5, "APPROVED"),
      rating("b", 4, "APPROVED"),
      rating("c", 1, "HIDDEN"),
      rating("d", 1, "PENDING"),
    ]);

    expect(csi).toBe(4.5);
  });

  it("если одобренных отзывов нет, CSI нет (BE-250)", async () => {
    expect(await csiOf([rating("a", 1, "HIDDEN")])).toBeNull();
    expect(await csiOf([])).toBeNull();
  });
});
