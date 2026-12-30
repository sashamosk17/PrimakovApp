import { User } from "../../../domain/entities/User";
import {
  IUserRepository,
  OwnPasswordChange,
  UserChanges,
  UserFilter,
  UserWithSession,
  PaginatedUsers,
  LAST_SUPERADMIN, USER_EMAIL_TAKEN,
  USER_NOT_FOUND,
  USER_PASSWORD_CHANGED,
  USER_ROLE_CHANGED,
} from "../../../domain/repositories/IUserRepository";
import { Result } from "../../../shared/Result";
import { Email } from "../../../domain/value-objects/Email";
import { Password } from "../../../domain/value-objects/Password";
import { Role } from "../../../shared/types";
import { MockSessionRepository } from "./MockSessionRepository";
import { normalizeName } from "../normalizedName";

// bcrypt-хеш "password123" — посчитан заранее, чтобы мок не хешировал при каждом создании
const SEED_PASSWORD_HASH = "$2b$10$BenjCmTrTxk9FR3bCsS.SO4JT5b4Gqb.7IPTJXt793XWevjoa3tnC";

/** Порядок списка как в Postgres: `created_at DESC, id`. */
const byNewestThenId = (a: User, b: User): number =>
  b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1);

/** Порядок `findByRole` как в Postgres: `last_name, first_name`. */
const byLastThenFirstName = (a: User, b: User): number =>
  a.lastName.localeCompare(b.lastName, "ru") || a.firstName.localeCompare(b.firstName, "ru");

/** Как в Postgres: списки не несут фото (BE-254). */
const withoutAvatar = (user: User): User =>
  user.avatarUrl
    ? Object.assign(Object.create(User.prototype) as User, user, { avatarUrl: undefined, avatarOmitted: true })
    : user;

export class MockUserRepository implements IUserRepository {
  private users: User[] = [];
  /** Как в Postgres: учётка и её сессии меняются вместе. */
  public readonly sessions = new MockSessionRepository();

  /** Без аргумента — набор тестовых учёток; с аргументом — только переданные. */
  constructor(initialUsers?: User[]) {
    if (initialUsers) {
      this.users = [...initialUsers];
    } else {
      this.initializeTestData();
    }
  }

  private initializeTestData(): void {
    const student1Email = Email.create("ivan.petrov@primakov.school").value;
    const student1Pass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "user-1",
        student1Email,
        student1Pass,
        "Иван",
        "Петров",
        "STUDENT",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        true,
        undefined,
        "10-А",
        "2010-04-12",
        "+7 (999) 111-22-33",
        "@ivan_petrov_gym"
      )
    );

    const student2Email = Email.create("maria.sokolova@primakov.school").value;
    const student2Pass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "user-2",
        student2Email,
        student2Pass,
        "Мария",
        "Соколова",
        "STUDENT",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        false,
        undefined,
        "10-А",
        "2010-07-25",
        "+7 (999) 222-33-44",
        "@maria_sokolova_gym"
      )
    );

    const student3Email = Email.create("aleksei.smirnov@primakov.school").value;
    const student3Pass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "user-3",
        student3Email,
        student3Pass,
        "Алексей",
        "Смирнов",
        "STUDENT",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        false,
        undefined,
        "11-Б",
        "2009-11-14",
        "+7 (999) 333-44-55",
        "@aleksei_smirnov_gym"
      )
    );

    // Test teachers
    const teacher1Email = Email.create("teacher.ivanov@primakov.school").value;
    const teacher1Pass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "teacher-1",
        teacher1Email,
        teacher1Pass,
        "Иван",
        "Иванов",
        "TEACHER",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        false,
        undefined,
        "Кафедра математики",
        "1980-05-18",
        "+7 (916) 123-45-67",
        "@ivanov_math"
      )
    );

    const teacher2Email = Email.create("teacher.sidorov@primakov.school").value;
    const teacher2Pass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "teacher-2",
        teacher2Email,
        teacher2Pass,
        "Виктор",
        "Сидоров",
        "TEACHER",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        false,
        undefined,
        "Кафедра словесности",
        "1976-12-03",
        "+7 (916) 234-56-78",
        "@sidorov_lit"
      )
    );

    // Admin
    const adminEmail = Email.create("admin@primakov.school").value;
    const adminPass = Password.fromHash(SEED_PASSWORD_HASH);
    this.users.push(
      new User(
        "admin-1",
        adminEmail,
        adminPass,
        "Администратор",
        "Примаков",
        "ADMIN",
        new Date("2024-01-01"),
        undefined,
        true,
        undefined,
        undefined,
        false,
        undefined,
        "Администрация",
        "1985-01-01",
        "+7 (495) 999-00-00",
        "@admin_primakov"
      )
    );
  }

  async findById(id: string): Promise<Result<User | null>> {
    const user = this.users.find((u) => u.id === id && !u.deletedAt) || null;
    return Result.ok(user);
  }

  async findByIdWithSession(id: string, sessionId: string): Promise<Result<UserWithSession | null>> {
    const user = this.users.find((u) => u.id === id && !u.deletedAt);
    return Result.ok(user ? { user, session: this.sessions.findOwn(id, sessionId) } : null);
  }

  async findByEmail(email: string): Promise<Result<User | null>> {
    const user = this.users.find((u) => u.email.value === email.toLowerCase() && !u.deletedAt) || null;
    return Result.ok(user);
  }

  async findByRole(role: Role): Promise<Result<User[]>> {
    const users = this.users.filter((u) => u.role === role && u.isActive && !u.deletedAt);
    return Result.ok(users.sort(byLastThenFirstName).map(withoutAvatar));
  }

  async findClassStudentIds(groupName: string): Promise<Result<string[]>> {
    const group = normalizeName(groupName);
    const students = this.users.filter((u) => u.role === "STUDENT" && u.isActive && !u.deletedAt);
    return Result.ok(students.filter((u) => group && normalizeName(u.groupName) === group).map((u) => u.id));
  }

  async save(user: User): Promise<Result<void>> {
    const existingIndex = this.users.findIndex((u) => u.id === user.id);
    if (existingIndex >= 0) {
      // Как в Postgres: удалённую учётку save не воскрешает и не меняет (BE-101).
      if (this.users[existingIndex].deletedAt) return Result.fail(USER_NOT_FOUND);
      if (this.isEmailTaken(user.email, user.id)) return Result.fail(USER_EMAIL_TAKEN);
      this.users[existingIndex] = user;
    } else {
      if (this.isEmailTaken(user.email, user.id)) return Result.fail(USER_EMAIL_TAKEN);
      this.users.push(user);
    }
    return Result.ok();
  }

  async updatePassword(user: User, expectedRole?: Role, own?: OwnPasswordChange): Promise<Result<void>> {
    const stored = this.users.find((u) => u.id === user.id && !u.deletedAt);
    if (!stored) return Result.fail(USER_NOT_FOUND);
    if (expectedRole !== undefined && stored.role !== expectedRole) return Result.fail(USER_ROLE_CHANGED);
    // findById отдаёт сам хранимый объект: тогда его пароль уже новый и сверять нечего
    if (own && stored !== user && stored.password.hash !== own.previousHash) return Result.fail(USER_PASSWORD_CHANGED);
    stored.password = user.password;
    stored.mustChangePassword = user.mustChangePassword;
    stored.passwordChangedAt = user.passwordChangedAt;
    stored.tempPasswordExpiresAt = user.tempPasswordExpiresAt;
    this.sessions.endAll(user.id);
    if (own) await this.sessions.create(own.session);
    return Result.ok();
  }

  async setActive(id: string, isActive: boolean, expectedRole?: Role): Promise<Result<void>> {
    const stored = this.users.find((u) => u.id === id && !u.deletedAt);
    if (!stored) return Result.fail(USER_NOT_FOUND);
    if (expectedRole !== undefined && stored.role !== expectedRole) return Result.fail(USER_ROLE_CHANGED);
    if (!isActive && this.isLastActiveSuperadmin(stored)) return Result.fail(LAST_SUPERADMIN);
    stored.isActive = isActive;
    if (!isActive) this.sessions.endAll(id);
    return Result.ok();
  }

  async update(id: string, changes: UserChanges, expectedRole?: Role): Promise<Result<User>> {
    const stored = this.users.find((u) => u.id === id && !u.deletedAt);
    if (!stored) return Result.fail(USER_NOT_FOUND);
    if (expectedRole !== undefined && stored.role !== expectedRole) return Result.fail(USER_ROLE_CHANGED);
    const removesSuperadmin = changes.isActive === false || (changes.role !== undefined && changes.role !== "SUPERADMIN");
    if (removesSuperadmin && this.isLastActiveSuperadmin(stored)) return Result.fail(LAST_SUPERADMIN);

    const email = changes.email === undefined ? undefined : Email.create(changes.email).value;
    if (email && this.isEmailTaken(email, id)) return Result.fail(USER_EMAIL_TAKEN);
    const roleChanged = changes.role !== undefined && changes.role !== stored.role;
    if (roleChanged || changes.isActive === false) this.sessions.endAll(id);
    if (email) stored.email = email;
    if (changes.role !== undefined) stored.role = changes.role;
    if (changes.isActive !== undefined) stored.isActive = changes.isActive;
    if (changes.groupName !== undefined) stored.groupName = changes.groupName || undefined;
    stored.updateProfile(
      changes.firstName,
      changes.lastName,
      undefined,
      changes.twoFactorEnabled,
      changes.birthDate === "" ? null : changes.birthDate,
      changes.phone === "" ? null : changes.phone,
      changes.telegram === "" ? null : changes.telegram,
      undefined,
      changes.isBoarding
    );
    if (changes.showPhone !== undefined) stored.showPhone = changes.showPhone;
    if (changes.showTelegram !== undefined) stored.showTelegram = changes.showTelegram;
    if (changes.middleName !== undefined) stored.middleName = changes.middleName || undefined;
    if (changes.avatarUrl !== undefined) stored.avatarUrl = changes.avatarUrl || undefined;
    return Result.ok(stored);
  }

  /** Как UNIQUE в Postgres: удалённая, но не стёртая учётка тоже занимает email. */
  private isEmailTaken(email: Email, ownerId: string): boolean {
    return this.users.some((u) => u.id !== ownerId && u.email.value === email.value);
  }

  /** Как в Postgres (BE-136): последнего активного SUPERADMIN нельзя удалить, заблокировать или понизить. */
  private isLastActiveSuperadmin(user: User): boolean {
    const isActiveSuperadmin = (u: User) => u.role === "SUPERADMIN" && u.isActive && !u.deletedAt;
    return isActiveSuperadmin(user) && !this.users.some((u) => u.id !== user.id && isActiveSuperadmin(u));
  }

  async findPasswordHashes(): Promise<Result<string[]>> {
    return Result.ok(this.users.filter((u) => !u.deletedAt).map((u) => u.password.hash));
  }

  async findAll(filter?: UserFilter): Promise<Result<PaginatedUsers>> {
    let filtered = this.users.filter((u) => !u.deletedAt);

    if (filter?.role) {
      filtered = filtered.filter((u) => u.role === filter.role);
    }
    if (filter?.isActive !== undefined) {
      filtered = filtered.filter((u) => u.isActive === filter.isActive);
    }
    if (filter?.groupName) {
      filtered = filtered.filter((u) => u.groupName === filter.groupName);
    }
    if (filter?.search) {
      // Как ILIKE в Postgres: каждое поле отдельно, отчество — только у сотрудников; % и _ — буквально.
      const q = filter.search.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          u.firstName.toLowerCase().includes(q) ||
          u.lastName.toLowerCase().includes(q) ||
          (u.role !== "STUDENT" && !!u.middleName?.toLowerCase().includes(q)) ||
          u.email.value.toLowerCase().includes(q)
      );
    }

    const total = filtered.length;
    const page = Math.max(1, filter?.page || 1);
    const limit = Math.max(1, filter?.limit || 20);
    const totalPages = Math.ceil(total / limit) || 1;
    const offset = (page - 1) * limit;
    const users = [...filtered].sort(byNewestThenId).slice(offset, offset + limit).map(withoutAvatar);

    return Result.ok({
      users,
      total,
      page,
      limit,
      totalPages,
    });
  }

  async delete(id: string, expectedRole?: Role): Promise<Result<void>> {
    const user = this.users.find((u) => u.id === id && !u.deletedAt);
    if (!user) return Result.fail(USER_NOT_FOUND);
    if (expectedRole !== undefined && user.role !== expectedRole) return Result.fail(USER_ROLE_CHANGED);
    if (this.isLastActiveSuperadmin(user)) return Result.fail(LAST_SUPERADMIN);
    user.softDelete();
    this.sessions.endAll(id);
    return Result.ok();
  }

  /** Только учётки: записи других модулей лежат в своих моках, обезличивание есть лишь в Postgres (BE-68). */
  async purgeDeletedBefore(cutoff: Date): Promise<Result<number>> {
    const before = this.users.length;
    this.users = this.users.filter((u) => !u.deletedAt || u.deletedAt >= cutoff);
    return Result.ok(before - this.users.length);
  }

  async countByRole(): Promise<Result<Record<Role, number>>> {
    const counts: Record<Role, number> = {
      STUDENT: 0,
      TEACHER: 0,
      STAFF: 0,
      ADMIN: 0,
      SUPERADMIN: 0,
    };
    for (const u of this.users) {
      if (!u.deletedAt && u.isActive) {
        counts[u.role] = (counts[u.role] || 0) + 1;
      }
    }
    return Result.ok(counts);
  }
}
