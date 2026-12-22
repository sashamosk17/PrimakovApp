import { AdminCreateUserUseCase } from "./AdminCreateUserUseCase";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { createUserSchema, CreateUserRow } from "../../domain/validation/adminUserSchemas";
import { Result } from "../../shared/Result";
import { Actor } from "./userManagementPolicy";

export interface ImportedCredentials {
  email: string;
  temporaryPassword: string;
  temporaryPasswordExpiresAt: Date;
}

export interface BatchImportResult {
  importedCount: number;
  failedCount: number;
  errors: Array<{ email: string; error: string }>;
  /** Временные пароли созданных учёток — показываются администратору один раз. */
  credentials: ImportedCredentials[];
  /** id созданных учёток — только для журнала аудита, в HTTP-ответ не входят (BE-174). */
  createdUserIds: string[];
}

/** bcrypt выполняется в пуле libuv (4 потока по умолчанию) — больше параллельных строк не ускорит. */
const CONCURRENCY = 4;

type RowOutcome =
  | { ok: true; userId: string; credentials: ImportedCredentials }
  | { ok: false; email: string; error: string };

const emailOf = (row: unknown): string => {
  const email = (row as { email?: unknown } | null)?.email;
  return typeof email === "string" ? email : "";
};

export class AdminBatchImportUsersUseCase {
  private createUserUseCase: AdminCreateUserUseCase;

  constructor(userRepo: IUserRepository) {
    this.createUserUseCase = new AdminCreateUserUseCase(userRepo);
  }

  async execute(rows: unknown[], actor: Actor): Promise<Result<BatchImportResult>> {
    const outcomes: RowOutcome[] = [];
    const valid: CreateUserRow[] = [];
    const seen = new Set<string>();

    // Каждая строка проверяется отдельно: одна плохая строка не отменяет весь импорт
    for (const row of rows) {
      const parsed = createUserSchema.safeParse(row);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        outcomes.push({ ok: false, email: emailOf(row), error: `${issue.path.join(".") || "row"}: ${issue.message}` });
        continue;
      }
      const key = parsed.data.email.toLowerCase();
      if (seen.has(key)) {
        outcomes.push({ ok: false, email: parsed.data.email, error: "Duplicate email in this import" });
        continue;
      }
      seen.add(key);
      valid.push(parsed.data);
    }

    for (let i = 0; i < valid.length; i += CONCURRENCY) {
      const chunk = valid.slice(i, i + CONCURRENCY);
      outcomes.push(...(await Promise.all(chunk.map((u) => this.createOne(u, actor)))));
    }

    const credentials = outcomes.flatMap((o) => (o.ok ? [o.credentials] : []));
    const createdUserIds = outcomes.flatMap((o) => (o.ok ? [o.userId] : []));
    const errors = outcomes.flatMap((o) => (o.ok ? [] : [{ email: o.email, error: o.error }]));
    return Result.ok({ importedCount: credentials.length, failedCount: errors.length, errors, credentials, createdUserIds });
  }

  private async createOne(u: CreateUserRow, actor: Actor): Promise<RowOutcome> {
    const res = await this.createUserUseCase.execute({ ...u, actor });
    if (res.isFailure || !res.value) {
      return { ok: false, email: u.email, error: res.error || "Failed to create user" };
    }
    const { user, temporaryPassword, temporaryPasswordExpiresAt } = res.value;
    return {
      ok: true,
      userId: user.id,
      credentials: { email: user.email.value, temporaryPassword, temporaryPasswordExpiresAt },
    };
  }
}
