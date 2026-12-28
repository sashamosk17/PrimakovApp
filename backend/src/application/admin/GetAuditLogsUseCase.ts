import { IAuditRepository, AuditLogEntry, AuditQueryOptions } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey, moscowWallTime } from "../../shared/utils/moscowTime";
import { AuditLanguage, AuditText, describeAudit, entityIdOf, teacherIdOf } from "../audit/describeAudit";

export interface GetAuditLogsInput extends AuditQueryOptions {
  /** Московские дни YYYY-MM-DD, оба включительно. */
  from?: string;
  to?: string;
  lang?: AuditLanguage;
}

export type DescribedAuditLog = AuditLogEntry & AuditText;

export interface GetAuditLogsOutput {
  logs: DescribedAuditLog[];
  total: number;
}

export function auditQueryOf({ from, to, lang: _lang, ...options }: GetAuditLogsInput): AuditQueryOptions {
  return {
    ...options,
    ...(from && { fromDate: moscowWallTime(from, "00:00") }),
    ...(to && { beforeDate: moscowWallTime(addDaysToDateKey(to, 1), "00:00") }),
  };
}

/** Подписывает записи: имена и названия объектов читаются одним запросом на все. */
export async function describeLogs(
  auditRepo: IAuditRepository,
  logs: AuditLogEntry[],
  language: AuditLanguage
): Promise<Result<DescribedAuditLog[]>> {
  const ids = logs.flatMap((log) => [entityIdOf(log), teacherIdOf(log)]).filter((id): id is string => Boolean(id));
  const subjects = await auditRepo.getSubjects([...new Set(ids)]);
  if (subjects.isFailure) return storageFailure("Failed to retrieve audit logs", subjects.error);
  return Result.ok(logs.map((log) => ({ ...log, ...describeAudit(log, subjects.value, language) })));
}

export class GetAuditLogsUseCase {
  constructor(private readonly auditRepo: IAuditRepository) {}

  async execute(input: GetAuditLogsInput = {}): Promise<Result<GetAuditLogsOutput>> {
    const query = auditQueryOf(input);
    const logsRes = await this.auditRepo.getRecent(query);
    if (logsRes.isFailure) {
      return storageFailure("Failed to retrieve audit logs", logsRes.error);
    }
    const countRes = await this.auditRepo.count(query);
    if (countRes.isFailure) {
      return storageFailure("Failed to count audit logs", countRes.error);
    }
    const described = await describeLogs(this.auditRepo, logsRes.value, input.lang ?? "ru");
    if (described.isFailure) return Result.fail(described.error!);
    return Result.ok({ logs: described.value, total: countRes.value });
  }
}
