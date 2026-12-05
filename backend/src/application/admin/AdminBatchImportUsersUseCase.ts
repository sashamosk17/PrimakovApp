import { AdminCreateUserUseCase, CreateUserInput } from "./AdminCreateUserUseCase";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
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

export class AdminBatchImportUsersUseCase {
  private createUserUseCase: AdminCreateUserUseCase;

  constructor(userRepo: IUserRepository) {
    this.createUserUseCase = new AdminCreateUserUseCase(userRepo);
  }

  async execute(users: Omit<CreateUserInput, "actor">[], actor: Actor): Promise<Result<BatchImportResult>> {
    const errors: BatchImportResult["errors"] = [];
    const credentials: ImportedCredentials[] = [];

    for (const u of users) {
      const res = await this.createUserUseCase.execute({ ...u, actor });
      if (res.isSuccess && res.value) {
        const { user, temporaryPassword, temporaryPasswordExpiresAt } = res.value;
        credentials.push({ email: user.email.value, temporaryPassword, temporaryPasswordExpiresAt });
      } else {
        errors.push({ email: u.email, error: res.error || "Failed to create user" });
      }
    }

    return Result.ok({
      importedCount: credentials.length,
      failedCount: errors.length,
      errors,
      credentials,
    });
  }
}
