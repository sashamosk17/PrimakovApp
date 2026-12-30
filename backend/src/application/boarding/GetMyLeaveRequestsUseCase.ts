import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { LeaveStatus, LeaveTransportType } from "../../domain/entities/WeekendLeaveRequest";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Заявка для её автора: ни решившего сотрудника, ни служебных полей. */
export interface MyLeaveRequest {
  id: string;
  departureDate: string;
  returnDate: string;
  transportType: LeaveTransportType;
  /** EXPIRED — до возвращения заявку никто не рассмотрел. */
  status: LeaveStatus | "EXPIRED";
  createdAt: string;
}

export class GetMyLeaveRequestsUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute({ studentId, limit }: { studentId: string; limit: number }): Promise<Result<MyLeaveRequest[]>> {
    try {
      const now = this.now();
      const requests = await this.boardingRepository.getStudentLeaveRequests(studentId, limit);
      return Result.ok(
        requests.map(({ leave, expired }) => ({
          id: leave.id,
          departureDate: leave.departureDate,
          returnDate: leave.returnDate,
          transportType: leave.transportType,
          // Воркер закрывает просроченные раз в 15 минут — до этого в базе ещё PENDING
          status: expired || (leave.status === "PENDING" && leave.hasEndedBy(now)) ? "EXPIRED" : leave.status,
          createdAt: leave.createdAt.toISOString(),
        }))
      );
    } catch (error) {
      return storageFailure("Failed to load student leave requests", error);
    }
  }
}
