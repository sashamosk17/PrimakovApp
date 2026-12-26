/**
 * PostgreSQL implementation of IStoryRepository
 *
 * Handles story persistence with PostgreSQL database.
 * Manages story views and likes through junction tables (story_views, story_likes).
 * Implements soft delete functionality.
 */

import { Pool, QueryResultRow, PoolClient } from "pg";
import { Story, StoryLike } from "../../../domain/entities/Story";
import { IStoryRepository, STORY_NOT_FOUND } from "../../../domain/repositories/IStoryRepository";
import { Result } from "../../../shared/Result";
import { isUuid } from "../../../shared/utils/isUuid";
import { describeError } from "../../../shared/describeError";

/** Подзапрос, а не JOIN: второй JOIN размножил бы просмотры. Удалённые учётки не считаются, как и в getLikes. */
const LIKED_BY = `ARRAY(
                 SELECT sl.user_id FROM story_likes sl
                 JOIN users u ON u.id = sl.user_id AND u.deleted_at IS NULL
                 WHERE sl.story_id = s.id
               ) as liked_by`;

export class PostgresStoryRepository implements IStoryRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Story[]>> {
    try {
      const query = `
        SELECT s.id, s.title, s.description, s.image_url, s.video_url,
               s.author_id, s.created_at, s.expires_at, s.link_url, s.link_text, s.music_url,
               COALESCE(
                 array_agg(sv.user_id) FILTER (WHERE sv.user_id IS NOT NULL),
                 ARRAY[]::uuid[]
               ) as viewed_by,
               ${LIKED_BY}
        FROM stories s
        LEFT JOIN story_views sv ON s.id = sv.story_id
        WHERE s.deleted_at IS NULL AND s.expires_at > NOW()
        GROUP BY s.id
        ORDER BY s.created_at DESC
      `;

      const result = await this.pool.query(query);
      const stories = result.rows.map((row) => this.mapRowToStory(row));

      return Result.ok(stories);
    } catch (error) {
      console.error("Error getting all stories:", describeError(error));
      return Result.fail("Failed to get stories");
    }
  }

  async getById(id: string): Promise<Result<Story | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const query = `
        SELECT s.id, s.title, s.description, s.image_url, s.video_url,
               s.author_id, s.created_at, s.expires_at, s.link_url, s.link_text, s.music_url,
               COALESCE(
                 array_agg(sv.user_id) FILTER (WHERE sv.user_id IS NOT NULL),
                 ARRAY[]::uuid[]
               ) as viewed_by,
               ${LIKED_BY}
        FROM stories s
        LEFT JOIN story_views sv ON s.id = sv.story_id
        WHERE s.id = $1 AND s.deleted_at IS NULL
        GROUP BY s.id
      `;

      const result = await this.pool.query(query, [id]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const story = this.mapRowToStory(result.rows[0]);
      return Result.ok(story);
    } catch (error) {
      console.error("Error getting story by id:", describeError(error));
      return Result.fail("Failed to get story");
    }
  }

  async save(story: Story): Promise<Result<void>> {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      // Check if story exists
      const existsQuery = "SELECT id FROM stories WHERE id = $1";
      const existsResult = await client.query(existsQuery, [story.id]);

      if (existsResult.rows.length > 0) {
        // Update existing story
        const updateQuery = `
          UPDATE stories
          SET title = $2,
              description = $3,
              image_url = $4,
              video_url = $5,
              author_id = $6,
              expires_at = $7,
              link_url = $8,
              link_text = $9,
              music_url = $10
          WHERE id = $1 AND deleted_at IS NULL
        `;

        const updated = await client.query(updateQuery, [
          story.id,
          story.title,
          story.description,
          story.imageUrl || null,
          story.videoUrl || null,
          story.author || null,
          story.expiresAt,
          story.linkUrl || null,
          story.linkText || null,
          story.musicUrl || null,
        ]);

        // Удалена раньше или параллельным запросом: правка не должна её менять (BE-179)
        if (updated.rowCount === 0) {
          await client.query("ROLLBACK");
          return Result.fail(STORY_NOT_FOUND);
        }
      } else {
        // Insert new story
        const insertQuery = `
          INSERT INTO stories (id, title, description, image_url, video_url, author_id, created_at, expires_at, link_url, link_text, music_url)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        `;

        await client.query(insertQuery, [
          story.id,
          story.title,
          story.description,
          story.imageUrl || null,
          story.videoUrl || null,
          story.author || null,
          story.createdAt,
          story.expiresAt,
          story.linkUrl || null,
          story.linkText || null,
          story.musicUrl || null,
        ]);

        // Только для новой: у существующей viewedBy — снимок, просмотры пишет markAsViewed (BE-160)
        for (const userId of story.viewedBy) {
          await this.saveStoryView(client, story.id, userId);
        }
      }

      await client.query("COMMIT");
      return Result.ok();
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Error saving story:", describeError(error));
      return Result.fail("Failed to save story");
    } finally {
      client.release();
    }
  }

  async markAsViewed(storyId: string, userId: string): Promise<Result<void>> {
    try {
      // FOR SHARE ждёт параллельное удаление: просмотр удалённой сторис не пишется (BE-216)
      const query = `
        WITH story AS (
          SELECT id FROM stories WHERE id = $1 AND deleted_at IS NULL FOR SHARE
        ), viewed AS (
          INSERT INTO story_views (story_id, user_id, viewed_at)
          SELECT id, $2::uuid, NOW() FROM story
          ON CONFLICT (story_id, user_id) DO NOTHING
        )
        SELECT id FROM story
      `;

      const result = await this.pool.query(query, [storyId, userId]);
      return result.rows.length > 0 ? Result.ok() : Result.fail(STORY_NOT_FOUND);
    } catch (error) {
      console.error("Error marking story as viewed:", describeError(error));
      return Result.fail("Failed to mark story as viewed");
    }
  }

  async setLike(storyId: string, userId: string, liked: boolean): Promise<Result<void>> {
    try {
      if (!liked) {
        await this.pool.query("DELETE FROM story_likes WHERE story_id = $1 AND user_id = $2", [storyId, userId]);
        return Result.ok();
      }
      // FOR SHARE — как в markAsViewed: лайк удалённой сторис не пишется
      const query = `
        WITH story AS (
          SELECT id FROM stories WHERE id = $1 AND deleted_at IS NULL FOR SHARE
        ), liked AS (
          INSERT INTO story_likes (story_id, user_id)
          SELECT id, $2::uuid FROM story
          ON CONFLICT (story_id, user_id) DO NOTHING
        )
        SELECT id FROM story
      `;
      const result = await this.pool.query(query, [storyId, userId]);
      return result.rows.length > 0 ? Result.ok() : Result.fail(STORY_NOT_FOUND);
    } catch (error) {
      console.error("Error changing story like:", describeError(error));
      return Result.fail("Failed to change story like");
    }
  }

  async getLikes(storyId: string): Promise<Result<StoryLike[]>> {
    try {
      const query = `
        SELECT u.id, u.first_name, u.last_name, u.role, u.group_name, sl.liked_at
        FROM story_likes sl
        JOIN users u ON u.id = sl.user_id AND u.deleted_at IS NULL
        WHERE sl.story_id = $1
        ORDER BY sl.liked_at DESC, u.id
      `;
      const { rows } = await this.pool.query(query, [storyId]);
      return Result.ok(
        rows.map((row) => ({
          userId: row.id,
          firstName: row.first_name,
          lastName: row.last_name,
          role: row.role,
          groupName: row.group_name ?? undefined,
          likedAt: row.liked_at,
        })),
      );
    } catch (error) {
      console.error("Error getting story likes:", describeError(error));
      return Result.fail("Failed to get story likes");
    }
  }

  async delete(id: string): Promise<Result<boolean>> {
    try {
      const result = await this.pool.query(
        "UPDATE stories SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL",
        [id],
      );
      return Result.ok((result.rowCount ?? 0) > 0);
    } catch (error) {
      console.error("Error deleting story:", describeError(error));
      return Result.fail("Failed to delete story");
    }
  }

  /**
   * Save a story view record
   */
  private async saveStoryView(client: PoolClient, storyId: string, userId: string): Promise<void> {
    const query = `
      INSERT INTO story_views (story_id, user_id, viewed_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (story_id, user_id) DO NOTHING
    `;

    await client.query(query, [storyId, userId]);
  }

  /**
   * Map database row to Story entity
   * Converts viewed_by array from junction table to domain model format
   */
  private mapRowToStory(row: QueryResultRow): Story {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      imageUrl: row.image_url,
      videoUrl: row.video_url,
      createdAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      viewedBy: row.viewed_by || [],
      likedBy: row.liked_by,
      author: row.author_id,
      linkUrl: row.link_url,
      linkText: row.link_text,
      musicUrl: row.music_url,
    };
  }
}
