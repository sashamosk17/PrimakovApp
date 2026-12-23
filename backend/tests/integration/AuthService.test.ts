/**
 * Integration тесты для AuthService.
 * Проверяем реальное взаимодействие сервиса с MockUserRepository
 * без поднятия HTTP-слоя.
 */
import { AuthService } from "../../src/domain/services/AuthService";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";

function makeAuthService(): { service: AuthService; repo: MockUserRepository } {
  const repo = new MockUserRepository();
  const service = new AuthService(repo, repo.sessions);
  return { service, repo };
}

describe("AuthService — login()", () => {
  it("должен вернуть пользователя и JWT-токен при верных данных", async () => {
    const { service } = makeAuthService();

    const result = await service.login("ivan.petrov@primakov.school", "password123");

    expect(result.isSuccess).toBe(true);
    expect(result.value.user).toBeDefined();
    expect(result.value.token).toBeDefined();
    expect(typeof result.value.token).toBe("string");
  });

  it("должен вернуть 'Invalid credentials' для несуществующего пользователя", async () => {
    const { service } = makeAuthService();

    const result = await service.login("ghost@primakov.school", "password123");

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("Invalid credentials");
  });

  it("должен вернуть 'Invalid credentials' для неверного пароля", async () => {
    const { service } = makeAuthService();

    const result = await service.login("ivan.petrov@primakov.school", "WRONG");

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("Invalid credentials");
  });

  it("должен вернуть роль TEACHER для учителя", async () => {
    const { service } = makeAuthService();

    const result = await service.login("teacher.ivanov@primakov.school", "password123");

    expect(result.isSuccess).toBe(true);
    expect(result.value.user.role).toBe("TEACHER");
  });

  it("должен вернуть роль ADMIN для администратора", async () => {
    const { service } = makeAuthService();

    const result = await service.login("admin@primakov.school", "password123");

    expect(result.isSuccess).toBe(true);
    expect(result.value.user.role).toBe("ADMIN");
  });

  it("не меняет updatedAt: вход не правит учётную запись", async () => {
    const { service, repo } = makeAuthService();
    const updatedAt = new Date("2026-01-15T09:00:00.000Z");
    const stored = await repo.findByEmail("ivan.petrov@primakov.school");
    stored.value!.updatedAt = updatedAt;

    const result = await service.login("ivan.petrov@primakov.school", "password123");

    expect(result.isSuccess).toBe(true);
    expect(result.value.user.updatedAt).toEqual(updatedAt);
  });
});

