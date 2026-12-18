import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { AdminUpdateUserUseCase } from "../../src/application/admin/AdminUpdateUserUseCase";
import { SELF_ACCOUNT_FORBIDDEN } from "../../src/application/admin/userManagementPolicy";
import { LAST_SUPERADMIN } from "../../src/domain/repositories/IUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const actor = { userId: "admin-1", role: "ADMIN" as const };

describe("AdminUpdateUserUseCase", () => {
  let userRepo: MockUserRepository;
  let useCase: AdminUpdateUserUseCase;

  beforeEach(() => {
    userRepo = new MockUserRepository();
    useCase = new AdminUpdateUserUseCase(userRepo);
  });

  it("should successfully update user personal details and class (groupName)", async () => {
    const result = await useCase.execute({
      actor,
      userId: "user-1",
      firstName: "Иван-Обновленный",
      lastName: "Петров-Смирнов",
      groupName: "11-Б",
      role: "STUDENT",
    });

    expect(result.isSuccess).toBe(true);
    const updated = result.value;
    expect(updated.firstName).toBe("Иван-Обновленный");
    expect(updated.lastName).toBe("Петров-Смирнов");
    expect(updated.groupName).toBe("11-Б");

    // Verify persisted in repo
    const fetched = await userRepo.findById("user-1");
    expect(fetched.value?.firstName).toBe("Иван-Обновленный");
    expect(fetched.value?.groupName).toBe("11-Б");
  });

  it("should fail if user is not found", async () => {
    const result = await useCase.execute({
      actor,
      userId: "non-existent-id",
      firstName: "Тест",
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toMatch(/not found/i);
  });

  it("should fail if invalid email is provided", async () => {
    const result = await useCase.execute({
      actor,
      userId: "user-1",
      email: "invalid-email-address",
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toMatch(/email/i);
  });

  it("should successfully update user birthDate, phone, and telegram", async () => {
    const result = await useCase.execute({
      actor,
      userId: "user-1",
      birthDate: "2008-09-12",
      phone: "+7 (999) 777-66-55",
      telegram: "@primakov_star",
    });

    expect(result.isSuccess).toBe(true);
    const updated = result.value;
    expect(updated.birthDate).toBe("2008-09-12");
    expect(updated.phone).toBe("+7 (999) 777-66-55");
    expect(updated.telegram).toBe("@primakov_star");

    const fetched = await userRepo.findById("user-1");
    expect(fetched.value?.birthDate).toBe("2008-09-12");
    expect(fetched.value?.phone).toBe("+7 (999) 777-66-55");
    expect(fetched.value?.telegram).toBe("@primakov_star");
  });
});


describe("AdminUpdateUserUseCase — BE-136", () => {
  it("отказ «последний SUPERADMIN» не меняет ни роль, ни профиль", async () => {
    const userRepo = new MockUserRepository();
    await userRepo.save(new User("root-2", Email.create("root2@primakov.school").value!, Password.fromHash("x"), "Корень", "Супер", "SUPERADMIN", new Date()));

    const result = await new AdminUpdateUserUseCase(userRepo).execute({
      actor: { userId: "root-1", role: "SUPERADMIN" },
      userId: "root-2",
      role: "ADMIN",
      firstName: "Изменённое",
    });

    expect(result.error).toBe(LAST_SUPERADMIN);
    expect((await userRepo.findById("root-2")).value).toMatchObject({ role: "SUPERADMIN", firstName: "Корень" });
  });

  it("свою роль и блокировку себя не меняет даже SUPERADMIN", async () => {
    const userRepo = new MockUserRepository();
    const useCase = new AdminUpdateUserUseCase(userRepo);
    const self = { userId: "admin-1", role: "SUPERADMIN" as const };

    const demote = await useCase.execute({ actor: self, userId: "admin-1", role: "TEACHER" });
    const block = await useCase.execute({ actor: self, userId: "admin-1", isActive: false });

    expect(demote.error).toBe(SELF_ACCOUNT_FORBIDDEN);
    expect(block.error).toBe(SELF_ACCOUNT_FORBIDDEN);
    expect((await userRepo.findById("admin-1")).value).toMatchObject({ role: "ADMIN", isActive: true });
  });
});
