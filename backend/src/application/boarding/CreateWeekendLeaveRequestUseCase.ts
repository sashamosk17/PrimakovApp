import { randomUUID } from "crypto";
import {
  WeekendLeaveRequest,
  LeaveTransportType,
  MAX_ACTIVE_PENDING_LEAVES,
  leavePeriod,
} from "../../domain/entities/WeekendLeaveRequest";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Выезд — не позже чем через столько дней от текущего момента (BE-206). */
const MAX_DEPARTURE_AHEAD_DAYS = 180;
/** Летние каникулы помещаются целиком (BE-206). */
const MAX_LEAVE_DURATION_DAYS = 100;
/**
 * Столько заявка ещё должна длиться с момента подачи (или выезда, если он позже): иначе она сразу истекает
 * и не входит в лимит PENDING (BE-232).
 */
const MIN_LEAVE_DURATION_MINUTES = 60;

export const LEAVE_DEPARTURE_IN_PAST = "Departure date must not be in the past";
export const LEAVE_OVERLAPS = "Leave request overlaps an existing one";
export const LEAVE_DEPARTURE_TOO_FAR = `Departure date must be within ${MAX_DEPARTURE_AHEAD_DAYS} days from now`;
export const LEAVE_ALREADY_ENDED = "Return date must be in the future";
export const LEAVE_TOO_SHORT = `Leave must last at least ${MIN_LEAVE_DURATION_MINUTES} minutes, counting from now if it has already started`;
export const LEAVE_TOO_LONG = `Leave must not be longer than ${MAX_LEAVE_DURATION_DAYS} days`;
export const LEAVE_PENDING_LIMIT = `Нельзя иметь больше ${MAX_ACTIVE_PENDING_LEAVES} нерассмотренных заявок на выезд. Дождитесь решения воспитателя`;

export interface CreateWeekendLeaveRequestDTO {
  studentId: string;
  departureDate: string;
  returnDate: string;
  transportType: LeaveTransportType;
  guardianConfirmed?: boolean;
}

export class CreateWeekendLeaveRequestUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(request: CreateWeekendLeaveRequestDTO): Promise<Result<WeekendLeaveRequest>> {
    try {
      if (!request.studentId) {
        return Result.fail("Student ID is required");
      }
      if (!request.departureDate || !request.returnDate) {
        return Result.fail("Departure date and return date are required");
      }

      const validTransport: LeaveTransportType[] = ["SHUTTLE", "PARENTS", "INDEPENDENT"];
      if (!validTransport.includes(request.transportType)) {
        return Result.fail(`Invalid transport type: ${request.transportType}`);
      }

      const now = this.now();
      const startOfToday = moscowWallTime(moscowDateKey(now), "00:00");
      const { start, end } = leavePeriod(request.departureDate, request.returnDate);
      if (start < startOfToday.getTime()) {
        return Result.fail(LEAVE_DEPARTURE_IN_PAST);
      }
      if (end <= now.getTime()) {
        return Result.fail(LEAVE_ALREADY_ENDED);
      }
      if (end - Math.max(start, now.getTime()) < MIN_LEAVE_DURATION_MINUTES * 60 * 1000) {
        return Result.fail(LEAVE_TOO_SHORT);
      }
      if (start > now.getTime() + MAX_DEPARTURE_AHEAD_DAYS * DAY_MS) {
        return Result.fail(LEAVE_DEPARTURE_TOO_FAR);
      }
      if (end - start > MAX_LEAVE_DURATION_DAYS * DAY_MS) {
        return Result.fail(LEAVE_TOO_LONG);
      }

      const leaveRequest = new WeekendLeaveRequest(
        randomUUID(),
        request.studentId,
        request.departureDate,
        request.returnDate,
        request.transportType,
        "PENDING",
        request.guardianConfirmed ?? false,
        now
      );

      const outcome = await this.boardingRepository.createLeaveRequest(leaveRequest);
      if (outcome === "OVERLAPS") {
        return Result.fail(LEAVE_OVERLAPS);
      }
      if (outcome === "TOO_MANY_PENDING") {
        return Result.fail(LEAVE_PENDING_LIMIT);
      }

      return Result.ok<WeekendLeaveRequest>(leaveRequest);
    } catch (err) {
      return storageFailure("Failed to create leave request", err);
    }
  }
}

