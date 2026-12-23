import { AuthService } from "../../domain/services/AuthService";
import { Result } from "../../shared/Result";
import { User } from "../../domain/entities/User";

export class LoginUseCase {
  constructor(private readonly authService: AuthService) {}

  public async execute(email: string, password: string, userAgent?: string): Promise<Result<{ user: User; token: string }>> {
    const result = await this.authService.login(email, password, userAgent);
    if (result.isFailure) {
      return Result.fail(result.error as string);
    }
    return Result.ok({ user: result.value.user, token: result.value.token });
  }
}
