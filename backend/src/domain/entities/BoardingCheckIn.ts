import { CampusPresence } from "../value-objects/CampusZone";

export type CheckInStatus = "PRESENT" | "LATE" | "ABSENT" | "ON_LEAVE";

/** On campus: a late check-in is still a check-in, not an absence (BE-120). */
export function isOnCampus(status: string | undefined): boolean {
  const normalized = status?.toUpperCase();
  return normalized === "PRESENT" || normalized === "LATE";
}

export class BoardingCheckIn {
  constructor(
    public readonly id: string,
    public readonly studentId: string,
    public readonly checkInTime: Date = new Date(),
    public readonly status: CheckInStatus = "PRESENT",
    public readonly notes?: string,
    public readonly campusPresence: CampusPresence = "UNKNOWN"
  ) {}

  /** Ответ ученику: `campusPresence` в него не входит, помету видит только персонал в реестре (BE-137). */
  public toJSON() {
    return {
      id: this.id,
      studentId: this.studentId,
      checkInTime: this.checkInTime.toISOString(),
      status: this.status,
      notes: this.notes || null,
    };
  }
}

