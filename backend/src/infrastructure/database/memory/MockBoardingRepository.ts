import { BoardingCheckIn } from "../../../domain/entities/BoardingCheckIn";
import { WeekendLeaveRequest, leaveCreationRefusal } from "../../../domain/entities/WeekendLeaveRequest";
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
import { moscowDateKey, moscowWallTime } from "../../../shared/utils/moscowTime";

export class MockBoardingRepository implements IBoardingRepository {
  private checkIns: BoardingCheckIn[] = [];
  private leaveRequests: WeekendLeaveRequest[] = [];
  /** id заявки → решила ли её система. */
  private unnotified = new Map<string, boolean>();
  private expired = new Set<string>();
  /** Новые первыми. */
  private departures: BoardingDeparture[] = [];
  private boarders = new Map<string, { name: string; groupName: string }>();
  private staffNames = new Map<string, string>();

  addBoardingStudent(id: string, name: string, groupName: string): void {
    this.boarders.set(id, { name, groupName });
  }

  setStaffName(id: string, name: string): void {
    this.staffNames.set(id, name);
  }

  async checkIn(checkIn: BoardingCheckIn): Promise<void> {
    this.checkIns.push(checkIn);
  }

  async getStudentStatus(studentId: string, now: Date): Promise<StudentBoardingStatus> {
    const studentCheckIns = this.checkIns
      .filter((c) => c.studentId === studentId)
      .sort((a, b) => b.checkInTime.getTime() - a.checkInTime.getTime());

    const activeLeaves = this.leaveRequests
      .filter((l) => l.studentId === studentId && l.isActiveAt(now))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      lastCheckIn: studentCheckIns[0],
      activeLeave: activeLeaves[0],
      recentCheckIns: studentCheckIns.slice(0, 10),
    };
  }

  async createLeaveRequest(request: WeekendLeaveRequest): Promise<LeaveCreationOutcome> {
    const refusal = leaveCreationRefusal(
      request,
      this.leaveRequests.filter((r) => r.studentId === request.studentId)
    );
    if (refusal) return refusal;
    this.leaveRequests.push(request);
    return "CREATED";
  }

  async getLeaveRequests(filter: LeaveRequestFilter): Promise<WeekendLeaveRequest[]> {
    const { studentId, status, decidedCreatedSince, pendingReturnAfter, limit } = filter;
    const isPending = (r: WeekendLeaveRequest) => r.status === "PENDING";
    return this.leaveRequests
      .filter((r) => !studentId || r.studentId === studentId)
      .filter((r) => !status || r.status === status)
      .filter((r) => !decidedCreatedSince || isPending(r) || r.createdAt >= decidedCreatedSince)
      .filter((r) => !pendingReturnAfter || !isPending(r) || !r.hasEndedBy(pendingReturnAfter))
      .sort(
        (a, b) => Number(isPending(b)) - Number(isPending(a)) || b.createdAt.getTime() - a.createdAt.getTime()
      )
      .slice(0, limit);
  }

  async getStudentLeaveRequests(studentId: string, limit: number): Promise<StudentLeave[]> {
    return this.leaveRequests
      .filter((r) => r.studentId === studentId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((leave) => ({ leave, expired: this.expired.has(leave.id) }));
  }

  /** Имён мок не хранит: тесты подставляют их сами. */
  async getStudentNames(_studentIds: string[]): Promise<Map<string, string>> {
    return new Map();
  }

  async findLeaveRequestsByIds(ids: string[]): Promise<WeekendLeaveRequest[]> {
    return this.leaveRequests.filter((r) => ids.includes(r.id));
  }

  async updateLeaveRequestStatus(
    requestId: string,
    status: LeaveDecision,
    actorId: string,
    now: Date
  ): Promise<LeaveDecisionOutcome> {
    const req = this.leaveRequests.find((r) => r.id === requestId);
    if (!req) return "NOT_FOUND";
    if (req.studentId === actorId) return "OWN_REQUEST";
    if (req.status !== "PENDING") return "ALREADY_DECIDED";
    if (status === "APPROVED" && req.hasEndedBy(now)) return "EXPIRED";
    req.status = status;
    this.unnotified.set(req.id, false);
    return "UPDATED";
  }

  async closeEndedPendingLeaves(now: Date, limit: number, excludedIds: string[] = []): Promise<ClosedLeavesBatch> {
    const ended = this.leaveRequests
      .filter((r) => r.status === "PENDING" && r.hasEndedBy(now) && !excludedIds.includes(r.id))
      .slice(0, limit);
    for (const leave of ended) {
      leave.status = "REJECTED";
      this.unnotified.set(leave.id, true);
      this.expired.add(leave.id);
    }
    return { closedIds: ended.map((leave) => leave.id), skippedIds: [] };
  }

  async findUnnotifiedDecisions(limit: number): Promise<UnnotifiedDecision[]> {
    return this.leaveRequests
      .filter((leave) => this.unnotified.has(leave.id))
      .slice(0, limit)
      .map((leave) => ({ leave, expired: this.unnotified.get(leave.id) === true }));
  }

  async markDecisionsNotified(requestIds: string[]): Promise<void> {
    for (const id of requestIds) this.unnotified.delete(id);
  }

  async getBoardingRoster(checkedInSince: Date, now: Date): Promise<BoardingRosterItem[]> {
    // Demo student while nobody has ever checked in.
    if (this.checkIns.length === 0 && this.boarders.size === 0) {
      return [
        {
          studentId: "student-b-1",
          studentName: "Даниил Смирнов",
          groupName: "11Б",
          roomNumber: "204",
          status: "PRESENT",
          lastCheckInTime: new Date().toISOString(),
          hasActiveLeave: false,
        },
      ];
    }

    const studentIds = [...new Set([...this.boarders.keys(), ...this.checkIns.map((c) => c.studentId)])];
    const today = moscowWallTime(moscowDateKey(now), "00:00");
    return studentIds.map((studentId) => {
      const latest = this.checkIns
        .filter((c) => c.studentId === studentId && c.checkInTime >= checkedInSince)
        .sort((a, b) => b.checkInTime.getTime() - a.checkInTime.getTime())[0];
      return {
        studentId,
        studentName: this.boarders.get(studentId)?.name ?? "Ученик Пансиона",
        groupName: this.boarders.get(studentId)?.groupName ?? "10А",
        status: latest?.status ?? "ABSENT",
        lastCheckInTime: latest?.checkInTime.toISOString(),
        campusPresence: latest?.campusPresence,
        hasActiveLeave: this.leaveRequests.some((l) => l.studentId === studentId && l.isActiveAt(now)),
        departure: this.departureSince(studentId, today),
      };
    });
  }

  private departureSince(studentId: string, since: Date): BoardingRosterItem["departure"] {
    const mark = this.departures.find((d) => d.studentId === studentId && d.markedAt >= since);
    if (!mark) return undefined;
    return { departed: mark.departed, markedAt: mark.markedAt.toISOString(), markedByName: mark.markedByName };
  }

  async addDepartureMark(mark: NewDepartureMark): Promise<BoardingDeparture | null> {
    const student = this.boarders.get(mark.studentId);
    if (!student) return null;
    const saved: BoardingDeparture = {
      ...mark,
      studentName: student.name,
      groupName: student.groupName,
      markedByName: this.staffNames.get(mark.markedBy) ?? null,
    };
    this.departures.unshift(saved);
    return saved;
  }

  async findDepartures({ since, before, groupName, limit }: DepartureFilter): Promise<BoardingDeparture[]> {
    return this.departures
      .filter((d) => d.markedAt >= since && d.markedAt < before && (!groupName || d.groupName === groupName))
      .sort((a, b) => b.markedAt.getTime() - a.markedAt.getTime())
      .slice(0, limit);
  }

  clear(): void {
    this.departures = [];
    this.boarders.clear();
    this.staffNames.clear();
    this.checkIns = [];
    this.leaveRequests = [];
    this.unnotified.clear();
    this.expired.clear();
  }
}

