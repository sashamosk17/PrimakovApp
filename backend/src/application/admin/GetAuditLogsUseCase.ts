import { IAuditRepository, AuditLogEntry, AuditQueryOptions } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export type GetAuditLogsInput = AuditQueryOptions;

export interface GetAuditLogsOutput {
  logs: AuditLogEntry[];
  total: number;
}

export class GetAuditLogsUseCase {
  constructor(private readonly auditRepo: IAuditRepository) {}

  async execute(input: GetAuditLogsInput = {}): Promise<Result<GetAuditLogsOutput>> {
    const logsRes = await this.auditRepo.getRecent(input);
    if (logsRes.isFailure) {
      return storageFailure("Failed to retrieve audit logs", logsRes.error);
    }
    const countRes = await this.auditRepo.count(input);
    if (countRes.isFailure) {
      return storageFailure("Failed to count audit logs", countRes.error);
    }
    return Result.ok({ logs: logsRes.value, total: countRes.value });
  }
}
