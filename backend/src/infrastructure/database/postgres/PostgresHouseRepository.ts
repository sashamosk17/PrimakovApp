import { Pool, PoolClient, QueryResultRow } from "pg";
import { HousePointTransaction, HouseName, HouseCategory } from "../../../domain/entities/HousePointTransaction";
import {
  HOUSE_AWARD_REPEAT_WINDOW_MS,
  HouseAwardOutcome,
  HouseStanding,
  HouseStudent,
  IHouseRepository,
} from "../../../domain/repositories/IHouseRepository";

export class PostgresHouseRepository implements IHouseRepository {
  constructor(private readonly pool: Pool) {}

  /** Блокировка строки начислившего выстраивает его параллельные начисления в очередь (BE-156). */
  async addPoints(transaction: HousePointTransaction): Promise<HouseAwardOutcome> {
    const client = await this.pool.connect();
    let releaseError: Error | undefined;
    try {
      await client.query("BEGIN");
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", [transaction.awardedBy]);
      const rejection = await this.findRejection(client, transaction);
      if (rejection) {
        await client.query("ROLLBACK");
        return rejection;
      }
      await this.insertTransaction(client, transaction);
      await client.query("COMMIT");
      return "CREATED";
    } catch (error) {
      // Не удался ROLLBACK — соединение не возвращаем в пул: release(err) его закроет.
      await client.query("ROLLBACK").catch((rollbackError: Error) => { releaseError = rollbackError; });
      throw error;
    } finally {
      client.release(releaseError);
    }
  }

  private async findRejection(
    client: PoolClient,
    transaction: HousePointTransaction
  ): Promise<Exclude<HouseAwardOutcome, "CREATED"> | null> {
    if (transaction.studentId) {
      const student = await client.query(
        `SELECT 1 FROM users
         WHERE id = $1 AND house = $2 AND role = 'STUDENT' AND is_active AND deleted_at IS NULL`,
        [transaction.studentId, transaction.house]
      );
      if (student.rowCount === 0) return "INVALID_STUDENT";
    }
    const repeat = await client.query(
      `SELECT 1 FROM house_point_transactions
       WHERE awarded_by = $1 AND house = $2 AND points = $3 AND category = $4 AND reason = $5
         AND student_id IS NOT DISTINCT FROM $6::uuid AND created_at > $7 AND created_at < $8
       LIMIT 1`,
      [
        transaction.awardedBy,
        transaction.house,
        transaction.points,
        transaction.category,
        transaction.reason,
        transaction.studentId || null,
        new Date(transaction.createdAt.getTime() - HOUSE_AWARD_REPEAT_WINDOW_MS),
        new Date(transaction.createdAt.getTime() + HOUSE_AWARD_REPEAT_WINDOW_MS),
      ]
    );
    return repeat.rowCount === 0 ? null : "DUPLICATE";
  }

  private async insertTransaction(client: PoolClient, transaction: HousePointTransaction): Promise<void> {
    const query = `
      INSERT INTO house_point_transactions (id, house, points, category, reason, awarded_by, student_id, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;
    await client.query(query, [
      transaction.id,
      transaction.house,
      transaction.points,
      transaction.category,
      transaction.reason,
      transaction.awardedBy,
      transaction.studentId || null,
      transaction.createdAt,
    ]);
  }

  async getStudents(): Promise<HouseStudent[]> {
    const res = await this.pool.query<HouseStudent>(
      `SELECT id, email, house FROM users
       WHERE role = 'STUDENT' AND house IS NOT NULL AND is_active AND deleted_at IS NULL`
    );
    return res.rows;
  }

  async getRecentTransactions(limit: number = 20): Promise<HousePointTransaction[]> {
    const query = `
      SELECT id, house, points, category, reason, awarded_by, student_id, created_at
      FROM house_point_transactions
      ORDER BY created_at DESC
      LIMIT $1
    `;
    const res = await this.pool.query(query, [limit]);
    return res.rows.map(this.mapRowToTransaction);
  }

  async getHouseStandings(): Promise<HouseStanding[]> {
    const query = `
      SELECT 
        h.house,
        COALESCE(SUM(t.points), 0)::INTEGER as total_points
      FROM (
        VALUES ('NORTH'), ('SOUTH'), ('EAST'), ('WEST')
      ) AS h(house)
      LEFT JOIN house_point_transactions t ON t.house = h.house
      GROUP BY h.house
      ORDER BY total_points DESC, h.house
    `;
    const res = await this.pool.query(query);

    return res.rows.map((row, idx) => ({
      house: row.house,
      totalPoints: parseInt(row.total_points, 10) || 0,
      rank: idx + 1,
    }));
  }

  private mapRowToTransaction(row: QueryResultRow): HousePointTransaction {
    return new HousePointTransaction(
      row.id,
      row.house as HouseName,
      parseInt(row.points, 10),
      row.category as HouseCategory,
      row.reason,
      row.awarded_by,
      row.student_id || undefined,
      new Date(row.created_at)
    );
  }
}

