import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { describeError } from "../../shared/describeError";

interface Actor {
  actorId: string;
  actorEmail?: string;
  ipAddress?: string;
}

interface Entry {
  action: string;
  entityId?: string;
  details: Record<string, unknown>;
}

/** Без имени и id ученика. Сбой журнала не отменяет действие. */
export async function recordBoardingAudit(
  auditRepository: IAuditRepository | undefined,
  { actorId, actorEmail, ipAddress }: Actor,
  entry: Entry
): Promise<void> {
  if (!auditRepository) return;
  const failed = `Failed to write ${entry.action} audit record:`;
  try {
    const recorded = await auditRepository.record({
      userId: actorId,
      userEmail: actorEmail,
      entity: "BOARDING",
      ipAddress,
      ...entry,
    });
    if (recorded.isFailure) console.error(failed, recorded.error);
  } catch (error) {
    console.error(failed, describeError(error));
  }
}
