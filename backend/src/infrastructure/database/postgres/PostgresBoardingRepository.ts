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
  UnnotifiedDecision,
  BoardingRosterItem,
  ClosedLeavesBatch,
  LeaveCreationOutcome,
  LeaveDecision,
  LeaveDecisionOutcome,
  LeaveRequestFilter,
  StudentLeave,
} from "../../../domain/repositories/IBoardingRepository";
import { BoardingDeparture, DepartureFilter, NewDepartureMark } from "../../../domain/entities/BoardingDeparture";
import { moscowDateKey, moscowWallTime, utcDateKey } from "../../../shared/utils/moscowTime";

/** Сколько нерешённых заявок читается за один запрос. */
const PENDING_PAGE_SIZE = 200;

/**
 * День возвращения из строки в формате клиента; нестандартная строка — самый поздний день, её разбирает домен.
 * Выражение — ровно как в индексе idx_weekend_leave_approved_return (057), иначе он не используется.
 */
const LEAVE_RETURN_DAY = `(CASE WHEN return_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN left(return_date, 10) ELSE '9999-12-31' END) COLLATE "C"`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Выезд с более ранним днём возвращения к `now` закончился при любом смещении; точную границу проверяет домен. */
const earliestReturnDay = (now: Date): string => utcDateKey(new Date(now.getTime() - 2 * DAY_MS));

/** Колонки BoardingDeparture; `d` — отметка, `s` — ученик, `m` — кто отметил. */
const DEPARTURE_COLUMNS = `d.id, d.student_id, CONCAT(s.last_name, ' ', s.first_name) AS student_name, d.group_name,
  d.departed, d.marked_by, NULLIF(CONCAT_WS(' ', m.last_name, m.first_name), '') AS marked_by_name, d.marked_at`;

const mapRowToDeparture = (row: QueryResultRow): BoardingDeparture => ({
  id: row.id,
  studentId: row.student_id,
  studentName: row.student_name,
  groupName: row.group_name,
  departed: row.departed,
  markedBy: row.marked_by,
  markedByName: row.marked_by_name,
  markedAt: new Date(row.marked_at),
});

export class PostgresBoardingRepository implements IBoardingRepository {
  constructor(private readonly pool: Pool) {}

  async checkIn(checkIn: BoardingCheckIn): Promise<void> {
    const query = `
      INSERT INTO boarding_checkins (id, student_id, check_in_time, status, notes, created_at, campus_presence)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `;
    await this.pool.query(query, [
      checkIn.id,
      checkIn.studentId,
      checkIn.checkInTime,
      checkIn.status,
      checkIn.notes || null,
      new Date(),
      checkIn.campusPresence,
    ]);
  }

  async getStudentStatus(studentId: string, now: Date): Promise<StudentBoardingStatus> {
    const checkInsRes = await this.pool.query(
      `SELECT id, student_id, check_in_time, status, notes, campus_presence
       FROM boarding_checkins
       WHERE student_id = $1
       ORDER BY check_in_time DESC
       LIMIT 10`,
      [studentId]
    );

    const leavesRes = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests
       WHERE student_id = $1 AND status = 'APPROVED' AND ${LEAVE_RETURN_DAY} >= $2
       ORDER BY created_at DESC`,
      [studentId, earliestReturnDay(now)]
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
    const { status, pendingReturnAfter, limit } = filter;
    if (!pendingReturnAfter || (status && status !== "PENDING")) return this.selectLeaveRequests(filter);

    const pending = await this.findPending((leave) => !leave.hasEndedBy(pendingReturnAfter), limit, filter.studentId);
    if (status === "PENDING" || pending.length >= limit) return pending;

    // PENDING читаются первыми: заявку, решённую между запросами, отсекаем по id, чтобы не отдать дважды
    const decided = await this.selectLeaveRequests(
      { ...filter, limit: limit - pending.length },
      { decidedOnly: true, excludedIds: pending.map((leave) => leave.id) }
    );
    return [...pending, ...decided];
  }

  private async selectLeaveRequests(
    { studentId, status, decidedCreatedSince, limit }: LeaveRequestFilter,
    { decidedOnly = false, excludedIds = [] }: { decidedOnly?: boolean; excludedIds?: string[] } = {}
  ): Promise<WeekendLeaveRequest[]> {
    const res = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests
       WHERE ($1::uuid IS NULL OR student_id = $1)
         AND ($2::text IS NULL OR status = $2)
         AND ($3::timestamptz IS NULL OR status = 'PENDING' OR created_at >= $3)
         AND NOT ($5::boolean AND status = 'PENDING')
         AND id <> ALL($6::uuid[])
       ORDER BY (status = 'PENDING') DESC, created_at DESC, id
       LIMIT $4`,
      [studentId ?? null, status ?? null, decidedCreatedSince ?? null, limit, decidedOnly, excludedIds]
    );
    return res.rows.map(this.mapRowToLeave);
  }

  /**
   * Первые `limit` подходящих PENDING от новых к старым. Даты — строки в формате клиента, их сравнивает домен,
   * поэтому таблица читается страницами по PENDING_PAGE_SIZE, а не целиком (BE-219). Условие `created_at <=`
   * лишнее по смыслу, но с ним индекс читается с границы страницы, а не с начала (BE-233).
   */
  private async findPending(
    matches: (leave: WeekendLeaveRequest) => boolean,
    limit: number,
    studentId?: string
  ): Promise<WeekendLeaveRequest[]> {
    const found: WeekendLeaveRequest[] = [];
    // created_at — текстом: Date потерял бы микросекунды, и страницы пропустили бы строки. Формат задан явно:
    // `::text` зависит от DateStyle сервера и может не разобраться обратно (BE-241)
    let after: { created_at_text: string; id: string } | undefined;
    for (;;) {
      const { rows } = await this.pool.query(
        `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_text
         FROM weekend_leave_requests
         WHERE status = 'PENDING'
           AND ($1::uuid IS NULL OR student_id = $1)
           AND created_at <= COALESCE($2::timestamptz, 'infinity')
           AND ($2::timestamptz IS NULL OR created_at < $2 OR (created_at = $2 AND id > $3::uuid))
         ORDER BY created_at DESC, id
         LIMIT $4`,
        [studentId ?? null, after?.created_at_text ?? null, after?.id ?? null, PENDING_PAGE_SIZE]
      );
      found.push(...rows.map(this.mapRowToLeave).filter(matches));
      if (found.length >= limit || rows.length < PENDING_PAGE_SIZE) return found.slice(0, limit);
      after = rows[rows.length - 1];
    }
  }

  async getStudentLeaveRequests(studentId: string, limit: number): Promise<StudentLeave[]> {
    const { rows } = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at, expired
       FROM weekend_leave_requests
       WHERE student_id = $1
       ORDER BY created_at DESC, id
       LIMIT $2`,
      [studentId, limit]
    );
    return rows.map((row) => ({ leave: this.mapRowToLeave(row), expired: row.expired }));
  }

  async getStudentNames(studentIds: string[]): Promise<Map<string, string>> {
    if (studentIds.length === 0) return new Map();
    const { rows } = await this.pool.query<{ id: string; name: string }>(
      `SELECT id, CONCAT(last_name, ' ', first_name) AS name FROM users WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL`,
      [studentIds]
    );
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  async findLeaveRequestsByIds(ids: string[]): Promise<WeekendLeaveRequest[]> {
    const res = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests WHERE id = ANY($1::uuid[])`,
      [ids]
    );
    return res.rows.map(this.mapRowToLeave);
  }

  async updateLeaveRequestStatus(
    requestId: string,
    status: LeaveDecision,
    actorId: string,
    now: Date
  ): Promise<LeaveDecisionOutcome> {
    const res = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at
       FROM weekend_leave_requests WHERE id = $1`,
      [requestId]
    );
    if (!res.rowCount) return "NOT_FOUND";
    const leave = this.mapRowToLeave(res.rows[0]);
    if (leave.studentId === actorId) return "OWN_REQUEST";
    if (leave.status !== "PENDING") return "ALREADY_DECIDED";
    if (status === "APPROVED" && leave.hasEndedBy(now)) return "EXPIRED";

    // Автор и даты заявки не меняются, после чтения мог измениться только статус — его проверяет сам UPDATE
    const updated = await this.pool.query(
      `UPDATE weekend_leave_requests SET status = $1, pending_notice = 'DECIDED' WHERE id = $2 AND status = 'PENDING'`,
      [status, requestId]
    );
    return updated.rowCount ? "UPDATED" : "ALREADY_DECIDED";
  }

  async closeEndedPendingLeaves(now: Date, limit: number, excludedIds: string[] = []): Promise<ClosedLeavesBatch> {
    const excluded = new Set(excludedIds);
    const ended = await this.findPending((leave) => leave.hasEndedBy(now) && !excluded.has(leave.id), limit);
    if (ended.length === 0) return { closedIds: [], skippedIds: [] };
    // SKIP LOCKED: заявку, которую прямо сейчас решает сотрудник или другой экземпляр, не ждём и не затираем
    const res = await this.pool.query<{ id: string }>(
      `UPDATE weekend_leave_requests SET status = 'REJECTED', pending_notice = 'EXPIRED', expired = true
       WHERE id IN (
         SELECT id FROM weekend_leave_requests
         WHERE id = ANY($1::uuid[]) AND status = 'PENDING'
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id`,
      [ended.map((leave) => leave.id)]
    );
    const closed = new Set(res.rows.map((row) => row.id));
    return {
      closedIds: [...closed],
      skippedIds: ended.map((leave) => leave.id).filter((id) => !closed.has(id)),
    };
  }

  async findUnnotifiedDecisions(limit: number): Promise<UnnotifiedDecision[]> {
    const { rows } = await this.pool.query(
      `SELECT id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at, pending_notice
       FROM weekend_leave_requests
       WHERE pending_notice IS NOT NULL
       ORDER BY id
       LIMIT $1`,
      [limit]
    );
    return rows.map((row) => ({ leave: this.mapRowToLeave(row), expired: row.pending_notice === "EXPIRED" }));
  }

  async markDecisionsNotified(requestIds: string[]): Promise<void> {
    await this.pool.query(
      "UPDATE weekend_leave_requests SET pending_notice = NULL WHERE id = ANY($1::uuid[]) AND pending_notice IS NOT NULL",
      [requestIds]
    );
  }

  async getBoardingRoster(checkedInSince: Date, now: Date): Promise<BoardingRosterItem[]> {
    const query = `
      SELECT 
        u.id as student_id,
        CONCAT(u.last_name, ' ', u.first_name) as student_name,
        COALESCE(u.group_name, '') as group_name,
        c.status,
        c.check_in_time,
        c.campus_presence,
        d.departed,
        d.marked_at,
        d.marked_by_name
      FROM users u
      LEFT JOIN LATERAL (
        SELECT status, check_in_time, campus_presence 
        FROM boarding_checkins 
        WHERE student_id = u.id AND check_in_time >= $1
        ORDER BY check_in_time DESC 
        LIMIT 1
      ) c ON true
      LEFT JOIN LATERAL (
        SELECT b.departed, b.marked_at, NULLIF(CONCAT_WS(' ', m.last_name, m.first_name), '') AS marked_by_name
        FROM boarding_departure_marks b
        LEFT JOIN users m ON m.id = b.marked_by
        WHERE b.student_id = u.id AND b.marked_at >= $2
        ORDER BY b.marked_at DESC, b.id
        LIMIT 1
      ) d ON true
      WHERE u.role = 'STUDENT' AND u.is_boarding = true AND u.deleted_at IS NULL
      ORDER BY u.last_name, u.first_name
    `;

    const [res, studentsOnLeave] = await Promise.all([
      this.pool.query(query, [checkedInSince, moscowWallTime(moscowDateKey(now), "00:00")]),
      this.getStudentsOnLeave(now),
    ]);
    return res.rows.map((row) => ({
      studentId: row.student_id,
      studentName: row.student_name,
      groupName: row.group_name,
      status: row.status || "ABSENT",
      lastCheckInTime: row.check_in_time ? new Date(row.check_in_time).toISOString() : undefined,
      campusPresence: row.campus_presence ?? undefined,
      hasActiveLeave: studentsOnLeave.has(row.student_id),
      departure: row.marked_at
        ? { departed: row.departed, markedAt: new Date(row.marked_at).toISOString(), markedByName: row.marked_by_name }
        : undefined,
    }));
  }

  async addDepartureMark(mark: NewDepartureMark): Promise<BoardingDeparture | null> {
    const { rows } = await this.pool.query(
      `WITH d AS (
         INSERT INTO boarding_departure_marks (id, student_id, group_name, departed, marked_by, marked_at)
         SELECT $1, id, COALESCE(group_name, ''), $3, $4, $5 FROM users
         WHERE id = $2 AND role = 'STUDENT' AND is_boarding = true AND deleted_at IS NULL
         RETURNING *
       )
       SELECT ${DEPARTURE_COLUMNS} FROM d
       JOIN users s ON s.id = d.student_id
       LEFT JOIN users m ON m.id = d.marked_by`,
      [mark.id, mark.studentId, mark.departed, mark.markedBy, mark.markedAt]
    );
    return rows[0] ? mapRowToDeparture(rows[0]) : null;
  }

  async findDepartures({ since, before, groupName, limit }: DepartureFilter): Promise<BoardingDeparture[]> {
    const { rows } = await this.pool.query(
      `SELECT ${DEPARTURE_COLUMNS} FROM boarding_departure_marks d
       JOIN users s ON s.id = d.student_id
       LEFT JOIN users m ON m.id = d.marked_by
       WHERE d.marked_at >= $1 AND d.marked_at < $2 AND ($3::text IS NULL OR d.group_name = $3)
       ORDER BY d.marked_at DESC, d.id
       LIMIT $4`,
      [since, before, groupName ?? null, limit]
    );
    return rows.map(mapRowToDeparture);
  }

  /** Даты выезда — строки в формате клиента: сравниваем их в домене, `::timestamptz` упал бы на нестандартной. */
  private async getStudentsOnLeave(now: Date): Promise<Set<string>> {
    const res = await this.pool.query(
      `SELECT l.id, l.student_id, l.departure_date, l.return_date, l.transport_type, l.status, l.guardian_confirmed, l.created_at
       FROM weekend_leave_requests l
       JOIN users u ON u.id = l.student_id
       WHERE l.status = 'APPROVED' AND ${LEAVE_RETURN_DAY} >= $1
         AND u.role = 'STUDENT' AND u.is_boarding = true AND u.deleted_at IS NULL`,
      [earliestReturnDay(now)]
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
      row.notes || undefined,
      row.campus_presence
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

