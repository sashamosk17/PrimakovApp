import { AuditLogEntry, IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { formatDateKey, moscowDateKey } from "../../shared/utils/moscowTime";
import { auditQueryOf, describeLogs, DescribedAuditLog, GetAuditLogsInput } from "../admin/GetAuditLogsUseCase";
import { AuditLanguage } from "./describeAudit";

export const MAX_AUDIT_EXPORT_ROWS = 5000;
export const AUDIT_EXPORT_TOO_LARGE = "Too many rows, narrow the period";
/** Столько записей репозиторий отдаёт за один вызов. */
const PAGE = 200;

const TEXTS = {
  ru: { sheet: "Журнал", system: "Система или удалённая учётка", header: ["Дата", "Время", "Кто", "Email", "Действие", "Объект", "Изменения"] },
  en: { sheet: "Log", system: "System or deleted account", header: ["Date", "Time", "Who", "Email", "Action", "Object", "Changes"] },
};

const moscowTime = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });

function auditSheet(logs: DescribedAuditLog[], language: AuditLanguage): SheetToWrite {
  const texts = TEXTS[language];
  return {
    name: texts.sheet,
    columnWidths: [12, 8, 28, 30, 36, 60, 40],
    rows: [
      texts.header,
      ...logs.map((log) => [
        formatDateKey(moscowDateKey(log.createdAt)),
        moscowTime.format(log.createdAt),
        log.userName || (log.userId ? "" : texts.system),
        log.userEmail ?? "",
        log.actionText,
        log.objectText,
        log.changesText,
      ]),
    ],
  };
}

export class ExportAuditLogsUseCase {
  constructor(
    private readonly auditRepo: IAuditRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  async execute(input: GetAuditLogsInput): Promise<Result<{ sheet: SheetToWrite; rows: number }>> {
    const filters = auditQueryOf(input);
    // Записи, появившиеся во время чтения, сдвинули бы страницы
    const now = this.now();
    const query = { ...filters, beforeDate: filters.beforeDate && filters.beforeDate < now ? filters.beforeDate : now };

    const count = await this.auditRepo.count(query);
    if (count.isFailure) return storageFailure("Failed to export audit logs", count.error);
    // Неполный файл выглядел бы как полный отчёт
    if (count.value > MAX_AUDIT_EXPORT_ROWS) return Result.fail(AUDIT_EXPORT_TOO_LARGE);

    const logs: AuditLogEntry[] = [];
    for (let offset = 0; offset < count.value; offset += PAGE) {
      const page = await this.auditRepo.getRecent({ ...query, limit: PAGE, offset });
      if (page.isFailure) return storageFailure("Failed to export audit logs", page.error);
      logs.push(...page.value);
    }

    const language = input.lang ?? "ru";
    const described = await describeLogs(this.auditRepo, logs, language);
    if (described.isFailure) return Result.fail(described.error!);
    return Result.ok({ sheet: auditSheet(described.value, language), rows: logs.length });
  }
}
