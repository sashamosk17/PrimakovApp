import { IUserRepository } from "../repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { User } from "../entities/User";
import { signToken } from "../../shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../shared/constants";

export class AuthService {
  constructor(private readonly userRepository: IUserRepository) {}

  public async login(email: string, password: string): Promise<Result<{ user: User; token: string }>> {
    const userResult = await this.userRepository.findByEmail(email);
    if (userResult.isFailure || !userResult.value) {
      return Result.fail("Invalid credentials");
    }

    const user = userResult.value;
    if (!user.verify(password)) {
      return Result.fail("Invalid credentials");
    }
    // Заблокированной учётке токен не выдаётся (о блокировке сообщаем только при верном пароле)
    if (!user.isActive) {
      return Result.fail("Account is disabled");
    }

    user.updateLastLogin();

    const token = signToken({
      userId: user.id,
      email: user.email.value,
      role: user.role,
      permissions: ROLE_PERMISSIONS[user.role]
    });

    return Result.ok({ user, token });
  }
}
