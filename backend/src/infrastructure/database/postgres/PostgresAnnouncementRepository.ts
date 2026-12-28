/**
 * PostgreSQL implementation of IAnnouncementRepository
 *
 * Handles announcement persistence with PostgreSQL database.
 * Implements soft delete functionality.
 */

import { Pool, QueryResultRow } from "pg";
import { Announcement } from "../../../domain/entities/Announcement";
import { IAnnouncementRepository } from "../../../domain/repositories/IAnnouncementRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

// DATE читается текстом: pg превратил бы его в полночь местного времени
const COLUMNS = `id, title, description, content, image_url, date, category, author_id, created_at,
  audience_roles, audience_classes, expires_on::text AS expires_on, title_en, content_en`;

export class PostgresAnnouncementRepository implements IAnnouncementRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Announcement[]>> {
    try {
      const query = `
        SELECT ${COLUMNS}
        FROM announcements
        WHERE deleted_at IS NULL
        ORDER BY date DESC, created_at DESC
      `;

      const result = await this.pool.query(query);
      const announcements = result.rows.map((row) => this.mapRowToAnnouncement(row));

      return Result.ok(announcements);
    } catch (error) {
      console.error("Error getting all announcements:", describeError(error));
      return Result.fail("Failed to get announcements");
    }
  }

  async getById(id: string): Promise<Result<Announcement | null>> {
    try {
      const query = `
        SELECT ${COLUMNS}
        FROM announcements
        WHERE id = $1 AND deleted_at IS NULL
      `;

      const result = await this.pool.query(query, [id]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const announcement = this.mapRowToAnnouncement(result.rows[0]);
      return Result.ok(announcement);
    } catch (error) {
      console.error("Error getting announcement by id:", describeError(error));
      return Result.fail("Failed to get announcement");
    }
  }

  async getByCategory(category: string): Promise<Result<Announcement[]>> {
    try {
      const query = `
        SELECT ${COLUMNS}
        FROM announcements
        WHERE category = $1 AND deleted_at IS NULL
        ORDER BY date DESC, created_at DESC
      `;

      const result = await this.pool.query(query, [category]);
      const announcements = result.rows.map((row) => this.mapRowToAnnouncement(row));

      return Result.ok(announcements);
    } catch (error) {
      console.error("Error getting announcements by category:", describeError(error));
      return Result.fail("Failed to get announcements");
    }
  }

  async save(announcement: Announcement): Promise<Result<void>> {
    try {
      // Check if announcement exists
      const existsQuery = "SELECT id FROM announcements WHERE id = $1";
      const existsResult = await this.pool.query(existsQuery, [announcement.id]);

      if (existsResult.rows.length > 0) {
        // Update existing announcement
        const updateQuery = `
          UPDATE announcements
          SET title = $2,
              description = $3,
              content = $4,
              image_url = $5,
              date = $6,
              category = $7,
              author_id = $8,
              audience_roles = $9,
              audience_classes = $10,
              expires_on = $11,
              title_en = $12,
              content_en = $13
          WHERE id = $1
        `;

        await this.pool.query(updateQuery, [
          announcement.id,
          announcement.title,
          announcement.description,
          announcement.content || null,
          announcement.imageUrl || null,
          announcement.date,
          announcement.category,
          announcement.authorId,
          announcement.audienceRoles ?? [],
          announcement.audienceClasses ?? [],
          announcement.expiresOn ?? null,
          announcement.titleEn ?? null,
          announcement.contentEn ?? null,
        ]);
      } else {
        // Insert new announcement
        const insertQuery = `
          INSERT INTO announcements (id, title, description, content, image_url, date, category, author_id, created_at,
            audience_roles, audience_classes, expires_on, title_en, content_en)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        `;

        await this.pool.query(insertQuery, [
          announcement.id,
          announcement.title,
          announcement.description,
          announcement.content || null,
          announcement.imageUrl || null,
          announcement.date,
          announcement.category,
          announcement.authorId,
          announcement.createdAt,
          announcement.audienceRoles ?? [],
          announcement.audienceClasses ?? [],
          announcement.expiresOn ?? null,
          announcement.titleEn ?? null,
          announcement.contentEn ?? null,
        ]);
      }

      return Result.ok();
    } catch (error) {
      console.error("Error saving announcement:", describeError(error));
      return Result.fail("Failed to save announcement");
    }
  }

  /** Мягкое удаление: строка остаётся, чтения её не видят. Повтор и несуществующий id — успех. */
  async delete(id: string): Promise<Result<void>> {
    try {
      await this.pool.query(
        "UPDATE announcements SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL",
        [id],
      );
      return Result.ok();
    } catch (error) {
      console.error("Error deleting announcement:", describeError(error));
      return Result.fail("Failed to delete announcement");
    }
  }

  /**
   * Map database row to Announcement entity
   */
  private mapRowToAnnouncement(row: QueryResultRow): Announcement {
    return {
      id: row.id,
      title: row.title,
      content: row.content || row.description || '', // Use content if available, fallback to description
      createdAt: new Date(row.created_at),
      description: row.description,
      imageUrl: row.image_url,
      date: new Date(row.date),
      category: row.category as "EVENT" | "NEWS" | "MAINTENANCE" | "IMPORTANT",
      authorId: row.author_id,
      audienceRoles: row.audience_roles?.length ? row.audience_roles : undefined,
      audienceClasses: row.audience_classes?.length ? row.audience_classes : undefined,
      expiresOn: row.expires_on ?? undefined,
      titleEn: row.title_en ?? undefined,
      contentEn: row.content_en ?? undefined,
    };
  }
}
