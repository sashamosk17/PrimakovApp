import { Pool, QueryResultRow } from "pg";
import {
  ASSIGNMENT_TARGET_NOT_FOUND,
  ISubjectRepository,
  SUBJECT_EXISTS,
  SUBJECT_NOT_FOUND,
  TEACHER_ASSIGNMENT_NOT_FOUND,
  TeacherAssignment,
} from "../../../domain/repositories/ISubjectRepository";
import { Subject } from "../../../domain/entities/Subject";
import { Result } from "../../../shared/Result";
import { isUuid } from "../../../shared/utils/isUuid";
import { isForeignKeyViolation, isUniqueViolation } from "./pgErrors";
import { describeError } from "../../../shared/describeError";

const toSubject = (row: QueryResultRow): Subject =>
  new Subject(row.id, row.name, row.description, new Date(row.created_at), new Date(row.updated_at));

export class PostgresSubjectRepository implements ISubjectRepository {
  constructor(private readonly pool: Pool) {}

  async findAll(): Promise<Result<Subject[]>> {
    try {
      const query = `
        SELECT id, name, description, created_at, updated_at
        FROM subjects
        ORDER BY name ASC
      `;
      const res = await this.pool.query(query);
      const subjects = res.rows.map(toSubject);
      return Result.ok(subjects);
    } catch (error) {
      console.error("Error finding all subjects:", describeError(error));
      return Result.fail("Failed to fetch subjects");
    }
  }

  async findById(id: string): Promise<Subject | undefined> {
    if (!isUuid(id)) return undefined;
    const res = await this.pool.query(
      "SELECT id, name, description, created_at, updated_at FROM subjects WHERE id = $1",
      [id]
    );
    return res.rows.length === 0 ? undefined : toSubject(res.rows[0]);
  }

  async findByName(name: string): Promise<Subject | undefined> {
    const res = await this.pool.query(
      `SELECT id, name, description, created_at, updated_at
       FROM subjects
       WHERE LOWER(name) = LOWER($1)
       LIMIT 1`,
      [name.trim()]
    );
    return res.rows.length === 0 ? undefined : toSubject(res.rows[0]);
  }

  async create(subject: Subject): Promise<Result<Subject>> {
    try {
      const existing = await this.findByName(subject.name);
      if (existing) {
        return Result.fail(SUBJECT_EXISTS);
      }

      const query = `
        INSERT INTO subjects (id, name, description, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, description, created_at, updated_at
      `;
      const res = await this.pool.query(query, [
        subject.id,
        subject.name.trim(),
        subject.description || null,
        subject.createdAt,
        subject.updatedAt,
      ]);
      const r = res.rows[0];
      return Result.ok(
        toSubject(r)
      );
    } catch (error) {
      if (isUniqueViolation(error)) return Result.fail(SUBJECT_EXISTS);
      console.error("Error creating subject:", describeError(error));
      return Result.fail("Failed to create subject");
    }
  }

  async delete(id: string): Promise<Result<void>> {
    if (!isUuid(id)) return Result.fail(SUBJECT_NOT_FOUND);
    try {
      const query = `DELETE FROM subjects WHERE id = $1`;
      const { rowCount } = await this.pool.query(query, [id]);
      return rowCount ? Result.ok() : Result.fail(SUBJECT_NOT_FOUND);
    } catch (error) {
      console.error("Error deleting subject:", describeError(error));
      return Result.fail("Failed to delete subject");
    }
  }

  async getTeacherSubjects(teacherId: string): Promise<Result<Subject[]>> {
    try {
      if (!isUuid(teacherId)) {
        return Result.ok([]);
      }

      const query = `
        SELECT s.id, s.name, s.description, s.created_at, s.updated_at
        FROM subjects s
        JOIN teacher_subjects ts ON ts.subject_id = s.id
        WHERE ts.teacher_id = $1
        ORDER BY s.name ASC
      `;
      const res = await this.pool.query(query, [teacherId]);
      const subjects = res.rows.map(toSubject);
      return Result.ok(subjects);
    } catch (error) {
      console.error("Error getting teacher subjects:", describeError(error));
      return Result.fail("Failed to get teacher subjects");
    }
  }

  async assignTeacherSubject(teacherId: string, subjectId: string): Promise<Result<void>> {
    try {
      if (!isUuid(teacherId) || !isUuid(subjectId)) {
        return Result.fail(ASSIGNMENT_TARGET_NOT_FOUND);
      }

      const query = `
        INSERT INTO teacher_subjects (teacher_id, subject_id, created_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (teacher_id, subject_id) DO NOTHING
      `;
      await this.pool.query(query, [teacherId, subjectId]);
      return Result.ok();
    } catch (error) {
      if (isForeignKeyViolation(error)) return Result.fail(ASSIGNMENT_TARGET_NOT_FOUND);
      console.error("Error assigning teacher subject:", describeError(error));
      return Result.fail("Failed to assign teacher subject");
    }
  }

  async removeTeacherSubject(teacherId: string, subjectId: string): Promise<Result<void>> {
    try {
      if (!isUuid(teacherId) || !isUuid(subjectId)) {
        return Result.fail(TEACHER_ASSIGNMENT_NOT_FOUND);
      }

      const query = `
        DELETE FROM teacher_subjects
        WHERE teacher_id = $1 AND subject_id = $2
      `;
      const { rowCount } = await this.pool.query(query, [teacherId, subjectId]);
      return rowCount ? Result.ok() : Result.fail(TEACHER_ASSIGNMENT_NOT_FOUND);
    } catch (error) {
      console.error("Error removing teacher subject:", describeError(error));
      return Result.fail("Failed to remove teacher subject");
    }
  }

  async getAllAssignments(): Promise<Result<TeacherAssignment[]>> {
    try {
      const query = `
        SELECT ts.teacher_id, ts.subject_id, ts.created_at,
               s.name as subject_name,
               CONCAT_WS(' ', u.last_name, u.first_name, u.middle_name) as teacher_name
        FROM teacher_subjects ts
        JOIN subjects s ON s.id = ts.subject_id
        LEFT JOIN users u ON u.id = ts.teacher_id
        ORDER BY s.name ASC
      `;
      const res = await this.pool.query(query);
      const assignments: TeacherAssignment[] = res.rows.map((r) => ({
        teacherId: r.teacher_id,
        subjectId: r.subject_id,
        createdAt: new Date(r.created_at),
        teacherName: r.teacher_name,
        subjectName: r.subject_name,
      }));
      return Result.ok(assignments);
    } catch (error) {
      console.error("Error getting all assignments:", describeError(error));
      return Result.fail("Failed to get teacher assignments");
    }
  }
}

