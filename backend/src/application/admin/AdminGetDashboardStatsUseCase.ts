import { BoardingHours, rosterCheckInCutoff } from "../boarding/curfewClock";
import { isOnCampus } from "../../domain/entities/BoardingCheckIn";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IRequestRepository, Request } from "../../domain/repositories/IRequestRepository";
import { IRatingRepository } from "../../domain/repositories/IRatingRepository";
import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { Announcement, isExpired } from "../../domain/entities/Announcement";
import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { Role } from "../../shared/types";
import { moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

/** null — значение не измеряется или считать его не по чему; 0 — настоящий ноль (BE-250). */
export interface DashboardMetrics {
  totalStudents: number;
  totalTeachers: number;
  totalAdmins: number;
  activeRequests: number;
  urgentRequestsCount: number;
  slaComplianceRate: number | null;
  csiIndex: number | null;
  boardingPresentRate: number | null;
  dauCount: number | null;
  dauPercentage: number | null;
  attendanceRate: null;
  canteenOrdersToday: null;
  scheduleCoverageRate: null;
  meshSyncStatus: null;
  meshLastSyncTime: null;
  apiLatencyMs: null;
  systemUptime: null;
}

export interface MetricSource {
  available: boolean;
  /** Из каких данных и за какой период считается; null — такие данные не собираются. */
  source: string | null;
  period: string | null;
}

export interface DashboardStatsOutput {
  metrics: DashboardMetrics;
  /** Активность по дням не хранится: у сессии известно только время последнего запроса. */
  weeklyActivity: null;
  sources: Record<keyof DashboardMetrics | "weeklyActivity", MetricSource>;
  recentRequests: Request[];
  recentAnnouncements: Announcement[];
}

type SourceInfo = Omit<MetricSource, "available">;

const NOT_COLLECTED: SourceInfo = { source: null, period: null };
const ACTIVE_ACCOUNTS: SourceInfo = { source: "active accounts", period: "now" };
const REQUESTS: SourceInfo = { source: "service requests", period: "now" };
const SESSIONS: SourceInfo = { source: "user sessions", period: "today (Europe/Moscow)" };

const SOURCES: Record<keyof DashboardStatsOutput["sources"], SourceInfo> = {
  totalStudents: ACTIVE_ACCOUNTS,
  totalTeachers: ACTIVE_ACCOUNTS,
  totalAdmins: ACTIVE_ACCOUNTS,
  activeRequests: REQUESTS,
  urgentRequestsCount: REQUESTS,
  slaComplianceRate: { source: "service requests", period: "all time" },
  csiIndex: { source: "approved teacher ratings", period: "all time" },
  boardingPresentRate: { source: "boarding check-ins", period: "current night" },
  dauCount: SESSIONS,
  dauPercentage: SESSIONS,
  attendanceRate: NOT_COLLECTED,
  canteenOrdersToday: NOT_COLLECTED,
  scheduleCoverageRate: NOT_COLLECTED,
  meshSyncStatus: NOT_COLLECTED,
  meshLastSyncTime: NOT_COLLECTED,
  apiLatencyMs: NOT_COLLECTED,
  systemUptime: NOT_COLLECTED,
  weeklyActivity: NOT_COLLECTED,
};

const ROLES: readonly Role[] = ["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"];
const RECENT_LIMIT = 5;

/** Сбой любого чтения — отказ всей сводки: null означал бы «нет данных», а не «не прочитали». */
function unwrap<T>(result: Result<T>): T {
  if (result.isFailure) throw new Error(result.error);
  return result.value;
}

/** Процент с одним знаком; не от чего считать — null. */
const percent = (part: number, total: number): number | null =>
  total === 0 ? null : Math.round((part / total) * 1000) / 10;

function describeSources(values: Record<keyof DashboardStatsOutput["sources"], unknown>): DashboardStatsOutput["sources"] {
  const entries = Object.entries(SOURCES).map(([key, info]) => [
    key,
    { available: values[key as keyof typeof SOURCES] !== null, ...info },
  ]);
  return Object.fromEntries(entries) as DashboardStatsOutput["sources"];
}

export class AdminGetDashboardStatsUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly requestRepo: IRequestRepository,
    private readonly ratingRepo: IRatingRepository,
    private readonly announcementRepo?: IAnnouncementRepository,
    private readonly boardingRepo?: IBoardingRepository,
    private readonly boardingHours?: BoardingHours,
    private readonly sessionRepo?: ISessionRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  async execute(): Promise<Result<DashboardStatsOutput>> {
    try {
      const accounts = await this.countAccounts();
      const requests = unwrap(
        this.requestRepo.getAll ? await this.requestRepo.getAll() : await this.requestRepo.getActive()
      );
      const active = requests.filter((r) => r.status === "PENDING" || r.status === "IN_PROGRESS");
      const dauCount = await this.countActiveToday();

      const metrics: DashboardMetrics = {
        totalStudents: accounts.STUDENT,
        totalTeachers: accounts.TEACHER,
        totalAdmins: accounts.ADMIN + accounts.SUPERADMIN,
        activeRequests: active.length,
        urgentRequestsCount: active.filter((r) => r.priority === "URGENT").length,
        slaComplianceRate: percent(requests.filter((r) => !r.slaBreached).length, requests.length),
        csiIndex: await this.getCsi(),
        boardingPresentRate: await this.getBoardingPresentRate(),
        dauCount,
        dauPercentage: dauCount === null ? null : percent(dauCount, ROLES.reduce((sum, role) => sum + accounts[role], 0)),
        attendanceRate: null,
        canteenOrdersToday: null,
        scheduleCoverageRate: null,
        meshSyncStatus: null,
        meshLastSyncTime: null,
        apiLatencyMs: null,
        systemUptime: null,
      };
      const recentAnnouncements = this.announcementRepo
        ? unwrap(await this.announcementRepo.getAll()).filter((a) => !isExpired(a, new Date())).slice(0, RECENT_LIMIT)
        : [];

      return Result.ok({
        metrics,
        weeklyActivity: null,
        sources: describeSources({ ...metrics, weeklyActivity: null }),
        recentRequests: requests.slice(0, RECENT_LIMIT),
        recentAnnouncements,
      });
    } catch (error) {
      return storageFailure("Failed to get dashboard stats", error);
    }
  }

  private async countAccounts(): Promise<Record<Role, number>> {
    if (this.userRepo.countByRole) return unwrap(await this.userRepo.countByRole());
    const counts = {} as Record<Role, number>;
    for (const role of ROLES) counts[role] = unwrap(await this.userRepo.findByRole(role)).length;
    return counts;
  }

  /** Только одобренные отзывы, как в GetTeacherRatingsUseCase (BE-116). */
  private async getCsi(): Promise<number | null> {
    const approved = unwrap(await this.ratingRepo.getAll()).filter((r) => r.status === "APPROVED");
    if (approved.length === 0) return null;
    return Math.round((approved.reduce((sum, r) => sum + r.value, 0) / approved.length) * 100) / 100;
  }

  private async getBoardingPresentRate(): Promise<number | null> {
    if (!this.boardingRepo) return null;
    const now = this.now();
    const roster = await this.boardingRepo.getBoardingRoster(rosterCheckInCutoff(now, this.boardingHours), now);
    return percent(roster.filter((r) => isOnCampus(r.status)).length, roster.length);
  }

  /** Сколько разных пользователей обращались к API с полуночи по Москве. */
  private async countActiveToday(): Promise<number | null> {
    if (!this.sessionRepo) return null;
    const midnight = moscowWallTime(moscowDateKey(this.now()), "00:00");
    return unwrap(await this.sessionRepo.countActiveUsersSince(midnight));
  }
}
