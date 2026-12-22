import { Pool, PoolClient, QueryResultRow } from "pg";
import { BoardingCheckIn, CheckInStatus } from "../../../domain/entities/BoardingCheckIn";
import {
  WeekendLeaveRequest,
  LeaveTransportType,
  LeaveStatus,
  leaveCreationRefusal,
} from "../../../domain/entities/WeekendLeaveRequest";
import {
  IBoardingRepository,
  StudentBoardingStatus,
  BoardingRosterItem,
  LeaveCreationOutcome,
  LeaveDecision,
  LeaveDecisionOutcome,
  LeaveRequestFilter,
} from "../../../domain/repositories/IBoardingRepository";

export class PostgresBoardingRepository implements IBoardingRepository {
  constructor(private readonly pool: Pool) {}

  async checkIn(checkIn: BoardingCheckIn): Promise<void> {
    const query = `
      INSERT INTO boarding_checkins (id, student_id, check_in_time, status, notes, created_at)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;
    await this.pool.query(query, [
      checkIn.id,
      checkIn.studentId,
      checkIn.checkInTime,
      checkIn.status,
      checkIn.notes || null,
      new Date(),
    ]);
  }

  async getStudentStatus(studentId: string, now: Date): Promise<StudentBoardingStatus> {
    const checkInsRes = await this.pool.query(
      `SELECT id, student_id, check_in_time, status, notes
       FROM boarding_checkins
       WHERE student_id = $1
       ORDER BY check_in_time DESC
       LIMIT 10`,
      [studentId]
    );

    const leavesRes = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests
       WHERE student_id = $1 AND status = 'APPROVED'
       ORDER BY created_at DESC`,
      [studentId]
    );

    const recentCheckIns = checkInsRes.rows.map(this.mapRowToCheckIn);
    const lastCheckIn = recentCheckIns[0];
    const activeLeave = leavesRes.rows.map(this.mapRowToLeave).find((leave) => leave.isActiveAt(now));

    return {
      lastCheckIn,
      activeLeave,
      recentCheckIns,
    };
  }

  /**
   * Строка ученика блокируется до конца транзакции: параллельные заявки одного ученика идут по одной.
   * Пересечение и число нерассмотренных считает домен: даты хранятся строками в формате клиента.
   */
  async createLeaveRequest(request: WeekendLeaveRequest): Promise<LeaveCreationOutcome> {
    const client = await this.pool.connect();
    let releaseError: Error | undefined;
    try {
      await client.query("BEGIN");
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", [request.studentId]);
      const existing = await client.query(
        `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
         FROM weekend_leave_requests
         WHERE student_id = $1 AND status IN ('PENDING', 'APPROVED')`,
        [request.studentId]
      );
      const refusal = leaveCreationRefusal(request, existing.rows.map(this.mapRowToLeave));
      if (refusal) {
        await client.query("ROLLBACK");
        return refusal;
      }
      await this.insertLeaveRequest(client, request);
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

  private async insertLeaveRequest(client: PoolClient, request: WeekendLeaveRequest): Promise<void> {
    const query = `
      INSERT INTO weekend_leave_requests (id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;
    await client.query(query, [
      request.id,
      request.studentId,
      request.departureDate,
      request.returnDate,
      request.transportType,
      request.status,
      request.guardianConfirmed,
      request.createdAt,
    ]);
  }

  async getLeaveRequests(filter: LeaveRequestFilter): Promise<WeekendLeaveRequest[]> {
    const { studentId, status, decidedCreatedSince, pendingReturnAfter, limit } = filter;
    const endedPendingIds = pendingReturnAfter ? await this.getEndedPendingIds(pendingReturnAfter) : [];
    const res = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests
       WHERE ($1::uuid IS NULL OR student_id = $1)
         AND ($2::text IS NULL OR status = $2)
         AND ($3::timestamptz IS NULL OR status = 'PENDING' OR created_at >= $3)
         AND NOT (status = 'PENDING' AND id = ANY($5::uuid[]))
       ORDER BY (status = 'PENDING') DESC, created_at DESC, id
       LIMIT $4`,
      [studentId ?? null, status ?? null, decidedCreatedSince ?? null, limit, endedPendingIds]
    );
    return res.rows.map(this.mapRowToLeave);
  }

  /** Даты — строки в формате клиента, прошедшие отбирает домен; исключать их нужно до LIMIT, поэтому отдельный запрос. */
  private async getEndedPendingIds(now: Date): Promise<string[]> {
    const res = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests
       WHERE status = 'PENDING'`
    );
    return res.rows
      .map(this.mapRowToLeave)
      .filter((leave) => leave.hasEndedBy(now))
      .map((leave) => leave.id);
  }

  async updateLeaveRequestStatus(
    requestId: string,
    status: LeaveDecision,
    actorId: string
  ): Promise<LeaveDecisionOutcome> {
    const updated = await this.pool.query(
      `UPDATE weekend_leave_requests SET status = $1 WHERE id = $2 AND status = 'PENDING' AND student_id <> $3`,
      [status, requestId, actorId]
    );
    if (updated.rowCount) return "UPDATED";

    const existing = await this.pool.query<{ is_own: boolean }>(
      `SELECT student_id = $2 AS is_own FROM weekend_leave_requests WHERE id = $1`,
      [requestId, actorId]
    );
    if (!existing.rowCount) return "NOT_FOUND";
    return existing.rows[0].is_own ? "OWN_REQUEST" : "ALREADY_DECIDED";
  }

  async getBoardingRoster(checkedInSince: Date, now: Date): Promise<BoardingRosterItem[]> {
    const query = `
      SELECT 
        u.id as student_id,
        CONCAT(u.last_name, ' ', u.first_name) as student_name,
        COALESCE(u.group_name, '') as group_name,
        c.status,
        c.check_in_time
      FROM users u
      LEFT JOIN LATERAL (
        SELECT status, check_in_time 
        FROM boarding_checkins 
        WHERE student_id = u.id AND check_in_time >= $1
        ORDER BY check_in_time DESC 
        LIMIT 1
      ) c ON true
      WHERE u.role = 'STUDENT' AND u.is_boarding = true AND u.deleted_at IS NULL
      ORDER BY u.last_name, u.first_name
    `;

    const [res, studentsOnLeave] = await Promise.all([
      this.pool.query(query, [checkedInSince]),
      this.getStudentsOnLeave(now),
    ]);
    return res.rows.map((row) => ({
      studentId: row.student_id,
      studentName: row.student_name,
      groupName: row.group_name,
      status: row.status || "ABSENT",
      lastCheckInTime: row.check_in_time ? new Date(row.check_in_time).toISOString() : undefined,
      hasActiveLeave: studentsOnLeave.has(row.student_id),
    }));
  }

  /** Даты выезда — строки в формате клиента: сравниваем их в домене, `::timestamptz` упал бы на нестандартной. */
  private async getStudentsOnLeave(now: Date): Promise<Set<string>> {
    const res = await this.pool.query(
      `SELECT l.id, l.student_id, l.departure_date, l.return_date, l.transport_type, l.status, l.guardian_confirmed, l.created_at
       FROM weekend_leave_requests l
       JOIN users u ON u.id = l.student_id
       WHERE l.status = 'APPROVED' AND u.role = 'STUDENT' AND u.is_boarding = true AND u.deleted_at IS NULL`
    );
    return new Set(
      res.rows
        .map(this.mapRowToLeave)
        .filter((leave) => leave.isActiveAt(now))
        .map((leave) => leave.studentId)
    );
  }

  private mapRowToCheckIn(row: QueryResultRow): BoardingCheckIn {
    return new BoardingCheckIn(
      row.id,
      row.student_id,
      new Date(row.check_in_time),
      row.status as CheckInStatus,
      row.notes || undefined
    );
  }

  private mapRowToLeave(row: QueryResultRow): WeekendLeaveRequest {
    return new WeekendLeaveRequest(
      row.id,
      row.student_id,
      row.departure_date,
      row.return_date,
      row.transport_type as LeaveTransportType,
      row.status as LeaveStatus,
      row.guardian_confirmed,
      new Date(row.created_at)
    );
  }
}

