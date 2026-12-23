/**
 * BE-172: импорт пользователей с занятым email на настоящем UNIQUE.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { AdminBatchImportUsersUseCase } from "../../../src/application/admin/AdminBatchImportUsersUseCase";
import { USER_EMAIL_TAKEN } from "../../../src/domain/repositories/IUserRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const ACTOR = { userId: "11111111-1111-4111-8111-111111111111", role: "SUPERADMIN" as const };
const TAKEN = "taken@primakov.school";
const rowOf = (email: string) => ({ email, firstName: "Пётр", lastName: "Петров", role: "STUDENT" });

describeWithDb("Импорт с занятым email (Postgres, BE-172)", () => {
  let db: PgTestDatabase;
  let users: PostgresUserRepository;
  let useCase: AdminBatchImportUsersUseCase;

  beforeAll(async () => {
    db = await createTestDatabase("import_email");
    users = new PostgresUserRepository(db.pool);
    useCase = new AdminBatchImportUsersUseCase(users);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  it("другой регистр занятого email — понятная ошибка", async () => {
    await useCase.execute([rowOf(TAKEN)], ACTOR);

    const result = await useCase.execute([rowOf("Taken@Primakov.School")], ACTOR);

    expect(result.value.errors).toEqual([{ email: "Taken@Primakov.School", error: USER_EMAIL_TAKEN }]);
  });

  it("email мягко удалённой учётки — понятная ошибка", async () => {
    await useCase.execute([rowOf(TAKEN)], ACTOR);
    const user = (await users.findByEmail(TAKEN)).value!;
    await users.delete(user.id);

    const result = await useCase.execute([rowOf(TAKEN)], ACTOR);

    expect(result.value.errors).toEqual([{ email: TAKEN, error: USER_EMAIL_TAKEN }]);
  });

  it("два параллельных импорта: создана одна учётка, второй получает понятную ошибку", async () => {
    // Оба импорта проходят проверку до записи любого из них
    let waiting = 0;
    let release: () => void = () => undefined;
    const bothChecked = new Promise<void>((resolve) => (release = resolve));
    const findByEmail = users.findByEmail.bind(users);
    jest.spyOn(users, "findByEmail").mockImplementation(async (email) => {
      const found = await findByEmail(email);
      if (++waiting === 2) release();
      await bothChecked;
      return found;
    });

    const results = await Promise.all([useCase.execute([rowOf(TAKEN)], ACTOR), useCase.execute([rowOf(TAKEN)], ACTOR)]);

    expect(results.map((r) => r.value.importedCount).sort()).toEqual([0, 1]);
    expect(results.flatMap((r) => r.value.errors)).toEqual([{ email: TAKEN, error: USER_EMAIL_TAKEN }]);
  });
});
