/**
 * ACC-01: жизненный цикл пароля корпоративной учётки —
 * политика паролей, временный пароль от администрации, обязательная смена при первом входе.
 */
import { hashSync } from "bcrypt";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { passwordPolicySchema, PASSWORD_MIN_LENGTH } from "../../src/domain/validation/passwordPolicy";
import { generateTemporaryPassword } from "../../src/shared/utils/temporaryPassword";

const NOW = new Date("2026-09-01T09:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function makeUser(): User {
  return new User(
    "user-1",
    Email.create("ivan.petrov@primakov.school").value,
    Password.fromHash(hashSync("password123", 4)),
    "Иван",
    "Петров",
    "STUDENT",
    new Date("2026-01-01T00:00:00Z")
  );
}

describe("passwordPolicySchema", () => {
  it("принимает пароль из 10+ символов с заглавной, строчной буквой и цифрой", () => {
    expect(passwordPolicySchema.safeParse("Primakov2026").success).toBe(true);
  });

  it.each([
    ["Short1Aa", `at least ${PASSWORD_MIN_LENGTH} characters`],
    ["lowercase123", "uppercase"],
    ["UPPERCASE123", "lowercase"],
    ["NoDigitsHere", "number"],
  ])("отклоняет %s (%s)", (password, message) => {
    const result = passwordPolicySchema.safeParse(password);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes(message))).toBe(true);
    }
  });

  it("отклоняет слишком длинный пароль (bcrypt учитывает только 72 байта)", () => {
    expect(passwordPolicySchema.safeParse("Aa1" + "x".repeat(70)).success).toBe(false);
  });
});

describe("generateTemporaryPassword", () => {
  it("генерирует пароль, проходящий политику паролей", () => {
    for (let i = 0; i < 50; i++) {
      expect(passwordPolicySchema.safeParse(generateTemporaryPassword()).success).toBe(true);
    }
  });

  it("не повторяется и не содержит похожих символов (0/O, 1/l/I)", () => {
    const passwords = new Set(Array.from({ length: 50 }, () => generateTemporaryPassword()));
    expect(passwords.size).toBe(50);
    for (const p of passwords) expect(p).not.toMatch(/[0O1lI]/);
  });
});

describe("Password (асинхронный bcrypt)", () => {
  it("create и compare работают асинхронно", async () => {
    const password = await Password.create("Primakov2026");
    expect(password.hash).not.toBe("Primakov2026");
    await expect(password.compare("Primakov2026")).resolves.toBe(true);
    await expect(password.compare("primakov2026")).resolves.toBe(false);
  });
});

describe("User: временный пароль и смена пароля", () => {
  it("новая учётка по умолчанию не требует смены пароля", () => {
    const user = makeUser();
    expect(user.mustChangePassword).toBe(false);
    expect(user.toJSON().mustChangePassword).toBe(false);
  });

  it("issueTemporaryPassword требует смены, задаёт срок действия и отзывает старые сессии", async () => {
    const user = makeUser();
    const expiresAt = new Date(NOW.getTime() + 7 * DAY_MS);

    user.issueTemporaryPassword(await Password.create("TempPass2026"), expiresAt, NOW);

    expect(user.mustChangePassword).toBe(true);
    expect(user.tempPasswordExpiresAt).toEqual(expiresAt);
    expect(user.passwordChangedAt).toEqual(NOW);
    await expect(user.verify("TempPass2026")).resolves.toBe(true);
    expect(user.toJSON().mustChangePassword).toBe(true);
  });

  it("isTemporaryPasswordExpired: истекает только временный пароль после срока", async () => {
    const user = makeUser();
    expect(user.isTemporaryPasswordExpired(NOW)).toBe(false);

    user.issueTemporaryPassword(await Password.create("TempPass2026"), new Date(NOW.getTime() + DAY_MS), NOW);

    expect(user.isTemporaryPasswordExpired(new Date(NOW.getTime() + DAY_MS - 1))).toBe(false);
    expect(user.isTemporaryPasswordExpired(new Date(NOW.getTime() + DAY_MS + 1))).toBe(true);
  });

  it("changePassword снимает требование смены и обновляет время смены пароля", async () => {
    const user = makeUser();
    user.issueTemporaryPassword(await Password.create("TempPass2026"), new Date(NOW.getTime() + DAY_MS), NOW);
    const later = new Date(NOW.getTime() + 60_000);

    user.changePassword(await Password.create("MyOwnPass2026"), later);

    expect(user.mustChangePassword).toBe(false);
    expect(user.tempPasswordExpiresAt).toBeUndefined();
    expect(user.passwordChangedAt).toEqual(later);
    expect(user.isTemporaryPasswordExpired(new Date(NOW.getTime() + 2 * DAY_MS))).toBe(false);
  });

  it("toJSON не раскрывает хеш пароля и срок временного пароля", async () => {
    const user = makeUser();
    user.issueTemporaryPassword(await Password.create("TempPass2026"), new Date(NOW.getTime() + DAY_MS), NOW);
    const json = JSON.stringify(user.toJSON());
    expect(json).not.toContain(user.password.hash);
    expect(json).not.toContain("tempPasswordExpiresAt");
  });
});
