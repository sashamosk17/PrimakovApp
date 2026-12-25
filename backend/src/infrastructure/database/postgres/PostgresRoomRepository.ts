/**
 * PostgreSQL implementation of IRoomRepository
 *
 * Handles room/classroom persistence with PostgreSQL database.
 * Used for campus navigation and schedule management.
 */

import { Pool, QueryResultRow } from "pg";
import { Result } from "../../../shared/Result";
import { Room, IRoomRepository, RoomRef } from "../../../domain/repositories/IRoomRepository";
import { describeError } from "../../../shared/describeError";
export { Room, IRoomRepository };

const ROOM_COLUMNS = `id, number, name, name_en, building, floor, capacity, latitude, longitude, description,
               block, type, access, is_demo, is_active, created_at, updated_at`;

export class PostgresRoomRepository implements IRoomRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Room[]>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE is_active = true
        ORDER BY building, floor, number
      `;

      const result = await this.pool.query(query);
      const rooms = result.rows.map((row) => this.mapRowToRoom(row));

      return Result.ok(rooms);
    } catch (error) {
      console.error("Error getting all rooms:", describeError(error));
      return Result.fail("Failed to get rooms");
    }
  }

  async getById(id: string): Promise<Result<Room | null>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE id = $1
      `;

      const result = await this.pool.query(query, [id]);

      if (result.rows.length === 0) {
        return Result.ok(null);
      }

      const room = this.mapRowToRoom(result.rows[0]);
      return Result.ok(room);
    } catch (error) {
      console.error("Error getting room by id:", describeError(error));
      return Result.fail("Failed to get room");
    }
  }

  async getByNumber(number: string): Promise<Result<Room[]>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE number = $1 AND is_active = true
        ORDER BY is_demo, building
      `;

      const result = await this.pool.query(query, [number]);
      return Result.ok(result.rows.map((row) => this.mapRowToRoom(row)));
    } catch (error) {
      console.error("Error getting room by number:", describeError(error));
      return Result.fail("Failed to get room");
    }
  }

  async findOnPublishedPlans(refs: RoomRef[]): Promise<Result<Room[]>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE (building, number) IN (SELECT * FROM unnest($1::text[], $2::text[]))
          AND is_active = true
          AND (is_demo OR verification = 'verified')
          AND map_version_id IN (SELECT v.id FROM map_versions v WHERE v.status = 'published')
      `;

      const result = await this.pool.query(query, [refs.map((ref) => ref.building), refs.map((ref) => ref.number)]);
      return Result.ok(result.rows.map((row) => this.mapRowToRoom(row)));
    } catch (error) {
      console.error("Error finding rooms on published plans:", describeError(error));
      return Result.fail("Failed to find rooms");
    }
  }

  async getByBuilding(building: string): Promise<Result<Room[]>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE building = $1 AND is_active = true
        ORDER BY floor, number
      `;

      const result = await this.pool.query(query, [building]);
      const rooms = result.rows.map((row) => this.mapRowToRoom(row));

      return Result.ok(rooms);
    } catch (error) {
      console.error("Error getting rooms by building:", describeError(error));
      return Result.fail("Failed to get rooms");
    }
  }

  async getByFloor(building: string, floor: number): Promise<Result<Room[]>> {
    try {
      const query = `
        SELECT ${ROOM_COLUMNS}
        FROM rooms
        WHERE building = $1 AND floor = $2 AND is_active = true
        ORDER BY number
      `;

      const result = await this.pool.query(query, [building, floor]);
      const rooms = result.rows.map((row) => this.mapRowToRoom(row));

      return Result.ok(rooms);
    } catch (error) {
      console.error("Error getting rooms by floor:", describeError(error));
      return Result.fail("Failed to get rooms");
    }
  }

  async save(room: Room): Promise<Result<void>> {
    try {
      const query = `
        INSERT INTO rooms (id, number, name, building, floor, capacity, latitude, longitude,
                          description, is_active, created_at, updated_at, name_en, block, type, access, is_demo)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      `;

      await this.pool.query(query, [
        room.id,
        room.number,
        room.name || null,
        room.building,
        room.floor,
        room.capacity ?? null,
        room.latitude ?? null,
        room.longitude ?? null,
        room.description || null,
        room.isActive,
        room.createdAt,
        room.updatedAt,
        room.nameEn ?? null,
        room.block ?? null,
        room.type ?? null,
        room.access,
        room.isDemo,
      ]);

      return Result.ok();
    } catch (error) {
      console.error("Error saving room:", describeError(error));
      return Result.fail("Failed to save room");
    }
  }

  async update(room: Room): Promise<Result<void>> {
    try {
      const query = `
        UPDATE rooms
        SET number = $2,
            name = $3,
            building = $4,
            floor = $5,
            capacity = $6,
            latitude = $7,
            longitude = $8,
            description = $9,
            is_active = $10,
            name_en = $11,
            block = $12,
            type = $13,
            access = $14,
            is_demo = $15,
            updated_at = NOW()
        WHERE id = $1
      `;

      await this.pool.query(query, [
        room.id,
        room.number,
        room.name || null,
        room.building,
        room.floor,
        room.capacity ?? null,
        room.latitude ?? null,
        room.longitude ?? null,
        room.description || null,
        room.isActive,
        room.nameEn ?? null,
        room.block ?? null,
        room.type ?? null,
        room.access,
        room.isDemo,
      ]);

      return Result.ok();
    } catch (error) {
      console.error("Error updating room:", describeError(error));
      return Result.fail("Failed to update room");
    }
  }

  /**
   * Map database row to Room object
   */
  private mapRowToRoom(row: QueryResultRow): Room {
    return {
      id: row.id,
      number: row.number,
      name: row.name,
      building: row.building,
      floor: row.floor,
      capacity: row.capacity,
      latitude: row.latitude === null ? undefined : parseFloat(row.latitude),
      longitude: row.longitude === null ? undefined : parseFloat(row.longitude),
      description: row.description,
      nameEn: row.name_en ?? undefined,
      block: row.block ?? undefined,
      type: row.type ?? undefined,
      access: row.access,
      isDemo: row.is_demo,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
