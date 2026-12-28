import { HousePointTransaction, HouseName } from "../../../domain/entities/HousePointTransaction";
import {
  HOUSE_AWARD_REPEAT_WINDOW_MS,
  HouseAwardOutcome,
  HouseStanding,
  HouseStudent,
  IHouseRepository,
} from "../../../domain/repositories/IHouseRepository";

export class MockHouseRepository implements IHouseRepository {
  private transactions: HousePointTransaction[] = [];

  /** students — активные ученики и их Дома: остальным начислить нельзя, как в Postgres. */
  constructor(private readonly students: { id: string; house: HouseName; email?: string }[] = []) {}

  async addPoints(transaction: HousePointTransaction): Promise<HouseAwardOutcome> {
    const { studentId, house } = transaction;
    if (studentId && !this.students.some((s) => s.id === studentId && s.house === house)) {
      return "INVALID_STUDENT";
    }
    if (this.transactions.some((saved) => this.isRepeat(saved, transaction))) {
      return "DUPLICATE";
    }
    this.transactions.push(transaction);
    return "CREATED";
  }

  private isRepeat(saved: HousePointTransaction, next: HousePointTransaction): boolean {
    return (
      saved.awardedBy === next.awardedBy &&
      saved.house === next.house &&
      saved.points === next.points &&
      saved.category === next.category &&
      saved.reason === next.reason &&
      (saved.studentId ?? null) === (next.studentId ?? null) &&
      Math.abs(saved.createdAt.getTime() - next.createdAt.getTime()) < HOUSE_AWARD_REPEAT_WINDOW_MS
    );
  }

  async getStudents(): Promise<HouseStudent[]> {
    return this.students.map((student) => ({ ...student, email: student.email ?? "" }));
  }

  async getRecentTransactions(limit: number = 20): Promise<HousePointTransaction[]> {
    return [...this.transactions]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  async getHouseStandings(): Promise<HouseStanding[]> {
    const validHouses: HouseName[] = ["NORTH", "SOUTH", "EAST", "WEST"];
    const totals: Record<HouseName, number> = {
      NORTH: 0,
      SOUTH: 0,
      EAST: 0,
      WEST: 0,
    };

    for (const tx of this.transactions) {
      if (totals[tx.house] !== undefined) {
        totals[tx.house] += tx.points;
      }
    }

    const standings = validHouses.map((house) => ({
      house,
      totalPoints: totals[house],
      rank: 0,
    }));

    // Sort descending by points
    standings.sort((a, b) => b.totalPoints - a.totalPoints);

    standings.forEach((s, idx) => {
      s.rank = idx + 1;
    });

    return standings;
  }

  clear(): void {
    this.transactions = [];
  }
}

