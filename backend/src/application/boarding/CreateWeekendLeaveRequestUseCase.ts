import { randomUUID } from "crypto";
import { WeekendLeaveRequest, LeaveTransportType, leavePeriod } from "../../domain/entities/WeekendLeaveRequest";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

export const LEAVE_DEPARTURE_IN_PAST = "Departure date must not be in the past";
export const LEAVE_OVERLAPS = "Leave request overlaps an existing one";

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
      if (leavePeriod(request.departureDate, request.returnDate).start < startOfToday.getTime()) {
        return Result.fail(LEAVE_DEPARTURE_IN_PAST);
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

      return Result.ok<WeekendLeaveRequest>(leaveRequest);
    } catch (err) {
      return storageFailure("Failed to create leave request", err);
    }
  }
}

