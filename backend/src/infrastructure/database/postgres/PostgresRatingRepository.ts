/**
 * PostgreSQL implementation of IRatingRepository
 *
 * Handles teacher rating persistence with PostgreSQL database.
 * Implements optimistic locking via version field.
 */

import { Pool, QueryResultRow } from "pg";
import { Rating } from "../../../domain/entities/Rating";
import { IRatingRepository, RATING_CONFLICT, RATING_NOT_FOUND } from "../../../domain/repositories/IRatingRepository";
import { Result } from "../../../shared/Result";
import { isUuid } from "../../../shared/utils/isUuid";
import { describeError } from "../../../shared/describeError";

export class PostgresRatingRepository implements IRatingRepository {
  constructor(private readonly pool: Pool) {}

  async getByTeacher(teacherId: string): Promise<Result<Rating[]>> {
    if (!isUuid(teacherId)) return Result.ok([]);
    try {
      const query = `
        SELECT id, teacher_id, user_id, value, comment, version, ip_hash, status, created_at, updated_at
        FROM ratings
        WHERE teacher_id = $1
        ORDER BY created_at DESC
      `;

      const result = await this.pool.query(query, [teacherId]);
      const ratings = result.rows.map((row) => this.mapRowToRating(row));

      return Result.ok(ratings);
    } catch (error) {
      console.error("Error getting ratings by teacher:", describeError(error));
      return Result.fail("Failed to get ratings");
    }
  }

  async getAll(): Promise<Result<Rating[]>> {
    try {
      const query = `
        SELECT id, teacher_id, user_id, value, comment, version, ip_hash, status, created_at, updated_at
        FROM ratings
        ORDER BY created_at DESC
      `;

      const result = await this.pool.query(query);
      const ratings = result.rows.map((row) => this.mapRowToRating(row));

      return Result.ok(ratings);
    } catch (error) {
      console.error("Error getting all ratings:", describeError(error));
      return Result.fail("Failed to get all ratings");
    }
  }

  async getById(id: string): Promise<Result<Rating | null>> {
    try {
      const query = `
        SELECT id, teacher_id, user_id, value, comment, version, ip_hash, status, created_at, updated_at
        FROM ratings
        WHERE id = $1
      `;

      const result = await this.pool.query(query, [id]);
      const row = result.rows[0];

      return Result.ok(row ? this.mapRowToRating(row) : null);
    } catch (error) {
      console.error("Error getting rating by id:", describeError(error));
      return Result.fail("Failed to get rating");
    }
  }

  async delete(id: string): Promise<Result<void>> {
    try {
      const result = await this.pool.query("DELETE FROM ratings WHERE id = $1", [id]);
      return result.rowCount ? Result.ok() : Result.fail(RATING_NOT_FOUND);
    } catch (error) {
      console.error("Error deleting rating:", describeError(error));
      return Result.fail("Failed to delete rating");
    }
  }

  // Статус задаётся только при вставке: повторная оценка не снимает решение модератора.
  async save(rating: Rating): Promise<Result<Rating>> {
    try {
      const query = `
        INSERT INTO ratings (id, teacher_id, user_id, value, comment, version, ip_hash, status, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (user_id, teacher_id) DO UPDATE
          SET value = EXCLUDED.value,
              comment = EXCLUDED.comment,
              version = ratings.version + 1,
              updated_at = EXCLUDED.updated_at
        RETURNING id, teacher_id, user_id, value, comment, version, ip_hash, status, created_at, updated_at
      `;

      const result = await this.pool.query(query, [
        rating.id,
        rating.teacherId,
        rating.userId,
        rating.value,
        rating.comment,
        rating.version,
        rating.ipHash || null,
        rating.status,
        rating.createdAt,
        rating.updatedAt,
      ]);

      return Result.ok(this.mapRowToRating(result.rows[0]));
    } catch (error) {
      console.error("Error saving rating:", describeError(error));
      return Result.fail("Failed to save rating");
    }
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    try {
      const res = await this.pool.query("DELETE FROM ratings WHERE created_at < $1", [cutoff]);
      return Result.ok(res.rowCount ?? 0);
    } catch (error) {
      console.error("[PostgresRatingRepository] Error deleting expired ratings:", describeError(error));
      return Result.fail("Failed to delete expired ratings");
    }
  }

  async update(rating: Rating): Promise<Result<void>> {
    try {
      // Optimistic locking: only update if version matches
      const query = `
        UPDATE ratings
        SET value = $2,
            comment = $3,
            version = version + 1,
            ip_hash = $4,
            status = $6,
            updated_at = NOW()
        WHERE id = $1 AND version = $5
      `;

      const result = await this.pool.query(query, [
        rating.id,
        rating.value,
        rating.comment,
        rating.ipHash || null,
        rating.version,
        rating.status,
      ]);

      // Check if update was successful (version matched)
      if (result.rowCount === 0) {
        return Result.fail(RATING_CONFLICT);
      }

      return Result.ok();
    } catch (error) {
      console.error("Error updating rating:", describeError(error));
      return Result.fail("Failed to update rating");
    }
  }

  /**
   * Map database row to Rating entity
   */
  private mapRowToRating(row: QueryResultRow): Rating {
    return new Rating(
      row.id,
      row.teacher_id,
      row.user_id,
      row.value,
      new Date(row.created_at),
      row.comment || '',
      new Date(row.updated_at),
      row.version,
      row.ip_hash,
      row.status
    );
  }
}
