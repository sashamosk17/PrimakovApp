import { AdminCreateUserUseCase, OnCreationUnconfirmed } from "./AdminCreateUserUseCase";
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
}

/**
 * Вызывается сразу после создания каждой учётки, чтобы её запись в журнале не ждала конца импорта (BE-238).
 * Не должен бросать: учётка уже создана.
 */
export type OnUserCreated = (userId: string) => Promise<void>;

export interface ImportCallbacks {
  onUserCreated?: OnUserCreated;
  onUnconfirmed?: OnCreationUnconfirmed;
}

/** bcrypt выполняется в пуле libuv (4 потока по умолчанию) — больше параллельных строк не ускорит. */
const CONCURRENCY = 4;

type RowOutcome =
  | { ok: true; credentials: ImportedCredentials }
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

  async execute(rows: unknown[], actor: Actor, callbacks: ImportCallbacks = {}): Promise<Result<BatchImportResult>> {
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
      const settled = await Promise.allSettled(chunk.map((u) => this.createOne(u, actor, callbacks)));
      // Сначала ждём всю пачку: иначе соседние учётки создались бы уже после ответа об ошибке (BE-238)
      for (const outcome of settled) {
        if (outcome.status === "rejected") throw outcome.reason;
        outcomes.push(outcome.value);
      }
    }

    const credentials = outcomes.flatMap((o) => (o.ok ? [o.credentials] : []));
    const errors = outcomes.flatMap((o) => (o.ok ? [] : [{ email: o.email, error: o.error }]));
    return Result.ok({ importedCount: credentials.length, failedCount: errors.length, errors, credentials });
  }

  private async createOne(u: CreateUserRow, actor: Actor, callbacks: ImportCallbacks): Promise<RowOutcome> {
    const res = await this.createUserUseCase.execute({ ...u, actor, onUnconfirmed: callbacks.onUnconfirmed });
    if (res.isFailure || !res.value) {
      return { ok: false, email: u.email, error: res.error || "Failed to create user" };
    }
    const { user, temporaryPassword, temporaryPasswordExpiresAt } = res.value;
    await callbacks.onUserCreated?.(user.id);
    return {
      ok: true,
      credentials: { email: user.email.value, temporaryPassword, temporaryPasswordExpiresAt },
    };
  }
}
