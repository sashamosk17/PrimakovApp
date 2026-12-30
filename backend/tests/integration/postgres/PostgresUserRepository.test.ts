/**
 * SQL PostgresUserRepository на настоящем Postgres (BE-19, BE-43a).
 * Каждый публичный метод вызывается на реальной БД; purgeDeletedBefore — в DeletedUserPurge.test.ts.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { User } from "../../../src/domain/entities/User";
import { Email } from "../../../src/domain/value-objects/Email";
import { Password } from "../../../src/domain/value-objects/Password";
import { Role } from "../../../src/shared/types";
import { LAST_SUPERADMIN, USER_EMAIL_TAKEN, USER_ROLE_CHANGED } from "../../../src/domain/repositories/IUserRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

/** Готовые bcrypt-хеши: хешировать в каждом тесте незачем. */
const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";
const OTHER_HASH = "$2b$10$zzzzzzzzzzzzzzzzzzzzzuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";
const CREATED_AT = new Date("2026-01-15T10:00:00.000Z");

interface UserOptions {
  role?: Role;
  firstName?: string;
  lastName?: string;
  groupName?: string;
  isActive?: boolean;
  createdAt?: Date;
  passwordHash?: string;
}

function makeUser(email: string, options: UserOptions = {}): User {
  const user = new User(
    randomUUID(),
    Email.create(email).value!,
    Password.fromHash(options.passwordHash ?? PASSWORD_HASH),
    options.firstName ?? "Иван",
    options.lastName ?? "Петров",
    options.role ?? "STUDENT",
    options.createdAt ?? CREATED_AT,
  );
  user.isActive = options.isActive ?? true;
  user.groupName = options.groupName;
  return user;
}

describeWithDb("PostgresUserRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("users_repo");
    repo = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function saveAll(...users: User[]): Promise<void> {
    for (const user of users) {
      const result = await repo.save(user);
      expect(result.isSuccess).toBe(true);
    }
  }

  it("truncateAll очищает сиды миграций, но сохраняет журнал миграций", async () => {
    const users = await db.pool.query("SELECT count(*)::int AS n FROM users");
    const migrations = await db.pool.query("SELECT count(*)::int AS n FROM migrations");

    expect(users.rows[0].n).toBe(0);
    expect(migrations.rows[0].n).toBeGreaterThan(0);
  });

  describe("save / findById / findByEmail", () => {
    it("save создаёт пользователя, findById и findByEmail читают те же поля", async () => {
      const user = makeUser("ivan.petrov@primakov.school", { role: "TEACHER" });

      const saved = await repo.save(user);
      const byId = await repo.findById(user.id);
      const byEmail = await repo.findByEmail("ivan.petrov@primakov.school");

      expect(saved.isSuccess).toBe(true);
      expect(byId.value?.email.value).toBe("ivan.petrov@primakov.school");
      expect(byId.value?.role).toBe("TEACHER");
      expect(byId.value?.password.hash).toBe(PASSWORD_HASH);
      expect(byId.value?.createdAt.toISOString()).toBe(CREATED_AT.toISOString());
      expect(byEmail.value?.id).toBe(user.id);
    });

    // birthDate ловит сдвиг DATE на день только при зоне процесса восточнее UTC (запуск с TZ=Europe/Moscow).
    it("необязательные поля профиля и жизненный цикл пароля сохраняются и читаются", async () => {
      const user = makeUser("full@primakov.school", { groupName: "10А" });
      user.birthDate = "2009-03-01";
      user.phone = "+7 900 000-00-00";
      user.telegram = "@full";
      user.vkId = "vk42";
      user.avatarUrl = "data:image/png;base64,iVBORw0KGgo=";
      user.twoFactorEnabled = true;
      user.mustChangePassword = true;
      user.passwordChangedAt = new Date("2026-01-16T08:00:00.000Z");
      user.tempPasswordExpiresAt = new Date("2026-01-23T08:00:00.000Z");

      await saveAll(user);
      const found = (await repo.findById(user.id)).value!;

      expect(found.groupName).toBe("10А");
      expect(found.birthDate).toBe("2009-03-01");
      expect(found.phone).toBe("+7 900 000-00-00");
      expect(found.telegram).toBe("@full");
      expect(found.vkId).toBe("vk42");
      expect(found.avatarUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
      expect(found.twoFactorEnabled).toBe(true);
      expect(found.mustChangePassword).toBe(true);
      expect(found.passwordChangedAt?.toISOString()).toBe("2026-01-16T08:00:00.000Z");
      expect(found.tempPasswordExpiresAt?.toISOString()).toBe("2026-01-23T08:00:00.000Z");
    });

    it("очищенные контакты записываются в БД как NULL (BE-87)", async () => {
      const user = makeUser("cleared@primakov.school");
      user.updateProfile(undefined, undefined, undefined, undefined, "2009-03-01", "+7 900 000-00-00", "@full");
      await saveAll(user);

      user.updateProfile(undefined, undefined, undefined, undefined, null, null, null);
      await saveAll(user);
      const { rows } = await db.pool.query("SELECT birth_date, phone, telegram FROM users WHERE id = $1", [user.id]);

      expect(rows).toEqual([{ birth_date: null, phone: null, telegram: null }]);
    });

    it("пустые необязательные поля читаются как undefined, флаги — как false", async () => {
      const user = makeUser("bare@primakov.school");

      await saveAll(user);
      const found = (await repo.findById(user.id)).value!;

      expect(found.groupName).toBeUndefined();
      expect(found.birthDate).toBeUndefined();
      expect(found.phone).toBeUndefined();
      expect(found.passwordChangedAt).toBeUndefined();
      expect(found.tempPasswordExpiresAt).toBeUndefined();
      expect(found.mustChangePassword).toBe(false);
      expect(found.twoFactorEnabled).toBe(false);
      expect(found.isActive).toBe(true);
    });

    it("findByEmail не зависит от регистра запроса", async () => {
      const user = makeUser("case@primakov.school");
      await saveAll(user);

      const found = await repo.findByEmail("CASE@Primakov.School");

      expect(found.value?.id).toBe(user.id);
    });

    it("несуществующий пользователь — Result.ok(null), а не ошибка", async () => {
      const byId = await repo.findById(randomUUID());
      const byEmail = await repo.findByEmail("nobody@primakov.school");

      expect(byId.isSuccess).toBe(true);
      expect(byId.value).toBeNull();
      expect(byEmail.isSuccess).toBe(true);
      expect(byEmail.value).toBeNull();
    });

    it("save существующего пользователя обновляет профиль, но не пароль", async () => {
      const user = makeUser("old@primakov.school");
      await saveAll(user);
      user.firstName = "Пётр";
      user.groupName = "11Б";
      user.password = Password.fromHash(OTHER_HASH);

      await saveAll(user);
      const found = await repo.findById(user.id);

      expect(found.value?.firstName).toBe("Пётр");
      expect(found.value?.groupName).toBe("11Б");
      expect(found.value?.password.hash).toBe(PASSWORD_HASH);
    });

    it("save с занятым email другого пользователя — Result.fail", async () => {
      await saveAll(makeUser("dup@primakov.school"));

      const result = await repo.save(makeUser("dup@primakov.school"));

      expect(result.error).toBe(USER_EMAIL_TAKEN);
    });

    it("findById с не-UUID — «не найдено», а не сбой хранилища (BE-140)", async () => {
      const result = await repo.findById("not-a-uuid");

      expect(result.isSuccess).toBe(true);
      expect(result.value).toBeNull();
    });
  });

  describe("delete", () => {
    it("мягкое удаление: проставляет deleted_at и блокирует учётку", async () => {
      const user = makeUser("gone@primakov.school");
      await saveAll(user);

      await repo.delete(user.id);
      const { rows } = await db.pool.query("SELECT deleted_at, is_active FROM users WHERE id = $1", [user.id]);

      expect(rows).toHaveLength(1);
      expect(rows[0].deleted_at).not.toBeNull();
      expect(rows[0].is_active).toBe(false);
    });

    it("удалённый пользователь не находится ни по id, ни по email", async () => {
      const user = makeUser("hidden@primakov.school");
      await saveAll(user);

      await repo.delete(user.id);

      expect((await repo.findById(user.id)).value).toBeNull();
      expect((await repo.findByEmail("hidden@primakov.school")).value).toBeNull();
    });

    it("повторное удаление — Result.fail, срок удаления не сдвигается (BE-101)", async () => {
      const user = makeUser("twice@primakov.school");
      await saveAll(user);
      await repo.delete(user.id);
      await db.pool.query("UPDATE users SET deleted_at = '2026-01-01T00:00:00' WHERE id = $1", [user.id]);

      const again = await repo.delete(user.id);
      const { rows } = await db.pool.query("SELECT deleted_at FROM users WHERE id = $1", [user.id]);

      expect(again.isFailure).toBe(true);
      expect(rows[0].deleted_at).toEqual(new Date(2026, 0, 1));
    });

    it("удаление несуществующего id — Result.fail", async () => {
      const result = await repo.delete(randomUUID());

      expect(result.isFailure).toBe(true);
    });

    it("save удалённого пользователя — Result.fail, строка не меняется (BE-101)", async () => {
      const user = makeUser("ghost@primakov.school");
      await saveAll(user);
      await repo.delete(user.id);
      user.firstName = "Призрак";

      const result = await repo.save(user);
      const { rows } = await db.pool.query("SELECT first_name, deleted_at FROM users WHERE id = $1", [user.id]);

      expect(result.isFailure).toBe(true);
      expect(rows[0].first_name).toBe("Иван");
      expect(rows[0].deleted_at).not.toBeNull();
    });
  });

  describe("findByRole", () => {
    it("возвращает только активных неудалённых пользователей роли, по фамилии и имени", async () => {
      const b = makeUser("b@primakov.school", { role: "TEACHER", lastName: "Борисов" });
      const a2 = makeUser("a2@primakov.school", { role: "TEACHER", lastName: "Алексеев", firstName: "Яков" });
      const a1 = makeUser("a1@primakov.school", { role: "TEACHER", lastName: "Алексеев", firstName: "Анна" });
      const blocked = makeUser("blocked@primakov.school", { role: "TEACHER", isActive: false });
      const deleted = makeUser("deleted@primakov.school", { role: "TEACHER" });
      const student = makeUser("student@primakov.school", { role: "STUDENT" });
      await saveAll(b, a2, a1, blocked, deleted, student);
      await repo.delete(deleted.id);

      const result = await repo.findByRole("TEACHER");

      expect(result.isSuccess).toBe(true);
      expect(result.value!.map((u) => u.id)).toEqual([a1.id, a2.id, b.id]);
    });
  });

  describe("updatePassword", () => {
    it("меняет хеш и поля жизненного цикла пароля, не трогая профиль", async () => {
      const user = makeUser("pwd@primakov.school", { firstName: "Олег" });
      await saveAll(user);
      user.firstName = "Не сохранять";
      user.password = Password.fromHash(OTHER_HASH);
      user.mustChangePassword = true;
      user.passwordChangedAt = new Date("2026-02-01T09:00:00.000Z");
      user.tempPasswordExpiresAt = new Date("2026-02-08T09:00:00.000Z");

      const result = await repo.updatePassword(user);
      const found = (await repo.findById(user.id)).value!;

      expect(result.isSuccess).toBe(true);
      expect(found.password.hash).toBe(OTHER_HASH);
      expect(found.mustChangePassword).toBe(true);
      expect(found.passwordChangedAt?.toISOString()).toBe("2026-02-01T09:00:00.000Z");
      expect(found.tempPasswordExpiresAt?.toISOString()).toBe("2026-02-08T09:00:00.000Z");
      expect(found.firstName).toBe("Олег");
    });

    it("снимает временный пароль: поля жизненного цикла обнуляются", async () => {
      const user = makeUser("temp-off@primakov.school");
      user.mustChangePassword = true;
      user.tempPasswordExpiresAt = new Date("2026-02-08T09:00:00.000Z");
      await saveAll(user);
      user.mustChangePassword = false;
      user.tempPasswordExpiresAt = undefined;

      await repo.updatePassword(user);
      const found = (await repo.findById(user.id)).value!;

      expect(found.mustChangePassword).toBe(false);
      expect(found.tempPasswordExpiresAt).toBeUndefined();
    });

    it("несуществующий или удалённый пользователь — Result.fail", async () => {
      const deleted = makeUser("pwd-deleted@primakov.school");
      await saveAll(deleted);
      await repo.delete(deleted.id);

      const missing = await repo.updatePassword(makeUser("ghost@primakov.school"));
      const removed = await repo.updatePassword(deleted);

      expect(missing.isFailure).toBe(true);
      expect(removed.isFailure).toBe(true);
    });
  });

  describe("setActive", () => {
    it("блокирует и разблокирует учётку", async () => {
      const user = makeUser("toggle@primakov.school");
      await saveAll(user);

      const blocked = await repo.setActive(user.id, false);
      const afterBlock = (await repo.findById(user.id)).value!;
      const unblocked = await repo.setActive(user.id, true);
      const afterUnblock = (await repo.findById(user.id)).value!;

      expect(blocked.isSuccess).toBe(true);
      expect(afterBlock.isActive).toBe(false);
      expect(unblocked.isSuccess).toBe(true);
      expect(afterUnblock.isActive).toBe(true);
    });

    it("удалённого пользователя не разблокирует — Result.fail", async () => {
      const user = makeUser("dead@primakov.school");
      await saveAll(user);
      await repo.delete(user.id);

      const result = await repo.setActive(user.id, true);
      const { rows } = await db.pool.query("SELECT is_active FROM users WHERE id = $1", [user.id]);

      expect(result.isFailure).toBe(true);
      expect(rows[0].is_active).toBe(false);
    });

    it("несуществующий пользователь — Result.fail", async () => {
      const result = await repo.setActive(randomUUID(), false);

      expect(result.isFailure).toBe(true);
    });
  });

  describe("findPasswordHashes", () => {
    it("отдаёт хеши всех неудалённых пользователей, включая заблокированных", async () => {
      const deleted = makeUser("h3@primakov.school");
      await saveAll(
        makeUser("h1@primakov.school"),
        makeUser("h2@primakov.school", { isActive: false }),
        deleted,
        makeUser("other@primakov.school", { passwordHash: OTHER_HASH }),
      );
      await repo.delete(deleted.id);

      const result = await repo.findPasswordHashes();

      expect([...result.value!].sort()).toEqual([PASSWORD_HASH, PASSWORD_HASH, OTHER_HASH].sort());
    });
  });

  describe("findAll", () => {
    it("без фильтра отдаёт неудалённых пользователей от новых к старым со значениями пагинации по умолчанию", async () => {
      const older = makeUser("older@primakov.school", { createdAt: new Date("2026-01-01T00:00:00Z") });
      const newer = makeUser("newer@primakov.school", { createdAt: new Date("2026-01-02T00:00:00Z") });
      const deleted = makeUser("removed@primakov.school");
      await saveAll(older, newer, deleted);
      await repo.delete(deleted.id);

      const result = await repo.findAll();

      expect(result.isSuccess).toBe(true);
      expect(result.value!.users.map((u) => u.id)).toEqual([newer.id, older.id]);
      expect(result.value).toMatchObject({ total: 2, page: 1, limit: 20, totalPages: 1 });
    });

    it("фильтрует по роли, активности и группе одновременно", async () => {
      const match = makeUser("match@primakov.school", { groupName: "9А" });
      await saveAll(
        match,
        makeUser("teacher@primakov.school", { role: "TEACHER", groupName: "9А" }),
        makeUser("inactive@primakov.school", { groupName: "9А", isActive: false }),
        makeUser("group@primakov.school", { groupName: "9Б" }),
      );

      const result = await repo.findAll({ role: "STUDENT", isActive: true, groupName: "9А" });

      expect(result.value!.users.map((u) => u.id)).toEqual([match.id]);
      expect(result.value!.total).toBe(1);
    });

    it("isActive=false находит только заблокированных", async () => {
      const blocked = makeUser("off@primakov.school", { isActive: false });
      await saveAll(blocked, makeUser("on@primakov.school"));

      const result = await repo.findAll({ isActive: false });

      expect(result.value!.users.map((u) => u.id)).toEqual([blocked.id]);
    });

    it("поиск без учёта регистра по имени, фамилии и email", async () => {
      const byFirst = makeUser("x1@primakov.school", { firstName: "Мария", lastName: "Кузнецова" });
      const byLast = makeUser("x2@primakov.school", { firstName: "Олег", lastName: "Марков" });
      const byEmail = makeUser("mar.k@primakov.school", { firstName: "Пётр", lastName: "Сидоров" });
      await saveAll(byFirst, byLast, byEmail, makeUser("x4@primakov.school", { firstName: "Анна", lastName: "Иванова" }));

      const byName = await repo.findAll({ search: "МАР" });
      const byMail = await repo.findAll({ search: "MAR.K" });

      expect(byName.value!.users.map((u) => u.id).sort()).toEqual([byFirst.id, byLast.id].sort());
      expect(byName.value!.total).toBe(2);
      expect(byMail.value!.users.map((u) => u.id)).toEqual([byEmail.id]);
    });

    it("% и _ в поиске ищутся буквально, а не как подстановочные символы", async () => {
      const percent = makeUser("pct@primakov.school", { lastName: "Сто%процентов" });
      const underscore = makeUser("under_score@primakov.school", { lastName: "Смирнов" });
      await saveAll(percent, underscore, makeUser("plain@primakov.school", { lastName: "Обычный" }));

      const byPercent = await repo.findAll({ search: "%" });
      const byUnderscore = await repo.findAll({ search: "_" });
      const withQuote = await repo.findAll({ search: "'\\" });

      expect(byPercent.value!.users.map((u) => u.id)).toEqual([percent.id]);
      expect(byUnderscore.value!.users.map((u) => u.id)).toEqual([underscore.id]);
      expect(withQuote.isSuccess).toBe(true);
      expect(withQuote.value!.total).toBe(0);
    });

    it("пагинация: страница и лимит, total и totalPages по всей выборке", async () => {
      const users = [1, 2, 3, 4, 5].map((day) =>
        makeUser(`p${day}@primakov.school`, { createdAt: new Date(`2026-01-0${day}T00:00:00Z`) }),
      );
      await saveAll(...users);

      const page2 = await repo.findAll({ page: 2, limit: 2 });
      const page3 = await repo.findAll({ page: 3, limit: 2 });

      expect(page2.value!.users.map((u) => u.id)).toEqual([users[2].id, users[1].id]);
      expect(page2.value).toMatchObject({ total: 5, page: 2, limit: 2, totalPages: 3 });
      expect(page3.value!.users.map((u) => u.id)).toEqual([users[0].id]);
    });

    it("при одинаковом created_at страницы не повторяют и не теряют строки (BE-101)", async () => {
      const users = Array.from({ length: 7 }, (_, i) => makeUser(`same${i}@primakov.school`));
      await saveAll(...users);

      const seen: string[] = [];
      for (let page = 1; page <= 4; page++) {
        const result = await repo.findAll({ page, limit: 2 });
        seen.push(...result.value!.users.map((u) => u.id));
      }

      expect(seen).toEqual(users.map((u) => u.id).sort());
    });

    it("некорректные page и limit приводятся к минимуму 1", async () => {
      await saveAll(makeUser("min@primakov.school"));

      const result = await repo.findAll({ page: -3, limit: -1 });

      expect(result.value).toMatchObject({ page: 1, limit: 1, total: 1, totalPages: 1 });
      expect(result.value!.users).toHaveLength(1);
    });

    it("пустая выборка — одна страница без пользователей", async () => {
      const result = await repo.findAll({ role: "ADMIN" });

      expect(result.value).toMatchObject({ users: [], total: 0, totalPages: 1 });
    });
  });

  describe("countByRole", () => {
    it("считает активных неудалённых по ролям, отсутствующие роли — 0", async () => {
      const deleted = makeUser("del-teacher@primakov.school", { role: "TEACHER" });
      await saveAll(
        makeUser("s1@primakov.school"),
        makeUser("s2@primakov.school"),
        makeUser("s3@primakov.school", { isActive: false }),
        makeUser("t1@primakov.school", { role: "TEACHER" }),
        deleted,
        makeUser("staff@primakov.school", { role: "STAFF" }),
      );
      await repo.delete(deleted.id);

      const result = await repo.countByRole();

      expect(result.value).toEqual({ STUDENT: 2, TEACHER: 1, STAFF: 1, ADMIN: 0, SUPERADMIN: 0 });
    });
  });

  describe("update (BE-139)", () => {
    it("пишет только переданные столбцы и возвращает свежую строку", async () => {
      const user = makeUser("part@primakov.school", { groupName: "10-А" });
      user.phone = "+7 999 000-00-00";
      await saveAll(user);
      await repo.update(user.id, { email: "moved@primakov.school", groupName: "11-Б" });

      const result = await repo.update(user.id, { firstName: "Пётр", phone: null });

      expect(result.isSuccess).toBe(true);
      expect(result.value.email.value).toBe("moved@primakov.school");
      const stored = (await repo.findById(user.id)).value!;
      expect(stored).toMatchObject({ firstName: "Пётр", lastName: "Петров", groupName: "11-Б", role: "STUDENT", isActive: true });
      expect(stored.phone).toBeUndefined();
      expect(stored.password.hash).toBe(PASSWORD_HASH);
    });

    it("фото читают только findById и findByEmail, выборки списком — лишь признак (BE-254)", async () => {
      const user = makeUser("photo@primakov.school");
      user.avatarUrl = "data:image/png;base64,iVBORw0KGgo=";
      await saveAll(user, makeUser("plain@primakov.school"));

      expect((await repo.findById(user.id)).value).toMatchObject({ avatarUrl: user.avatarUrl, hasAvatar: true });
      const lists = [(await repo.findAll()).value!.users, (await repo.findByRole("STUDENT")).value!];
      for (const users of lists) {
        const flags = Object.fromEntries(users.map((u) => [u.email.value, [u.avatarUrl, u.hasAvatar]]));
        expect(flags).toEqual({ "photo@primakov.school": [undefined, true], "plain@primakov.school": [undefined, false] });
      }
      const { user: ofSession } = (await repo.findByIdWithSession(user.id, randomUUID())).value!;
      expect([ofSession.avatarUrl, ofSession.hasAvatar]).toEqual([undefined, true]);
    });

    it("признак пансиона сохраняется, читается всеми выборками и меняется отдельно (BE-259)", async () => {
      const user = makeUser("boarder@primakov.school");
      user.isBoarding = true;
      await saveAll(user, makeUser("day@primakov.school"));

      expect((await repo.findById(user.id)).value!.isBoarding).toBe(true);
      expect((await repo.findByEmail("boarder@primakov.school")).value!.isBoarding).toBe(true);
      expect((await repo.findByEmail("day@primakov.school")).value!.isBoarding).toBe(false);
      expect((await repo.findByIdWithSession(user.id, randomUUID())).value!.user.isBoarding).toBe(true);
      expect((await repo.findAll({ search: "boarder" })).value!.users[0].isBoarding).toBe(true);

      await repo.update(user.id, { firstName: "Пётр" });
      expect((await repo.findById(user.id)).value!.isBoarding).toBe(true);
      expect((await repo.update(user.id, { isBoarding: false })).value.isBoarding).toBe(false);
    });

    it("видимость контактов: по умолчанию выключена, меняется отдельно, save её не трогает (BE-307)", async () => {
      const user = makeUser("share@primakov.school");
      await saveAll(user);
      expect((await repo.findById(user.id)).value).toMatchObject({ showPhone: false, showTelegram: false });

      expect((await repo.update(user.id, { showPhone: true })).value).toMatchObject({ showPhone: true, showTelegram: false });
      await repo.update(user.id, { phone: "+7 999 000-00-00" });
      await saveAll(user);

      expect((await repo.findById(user.id)).value).toMatchObject({ showPhone: true, showTelegram: false });
      expect((await repo.findAll()).value!.users[0]).toMatchObject({ showPhone: true, showTelegram: false });
    });

    it("пишет каждое поле в свой столбец, пустая строка очищает поле", async () => {
      const user = makeUser("all@primakov.school");
      await saveAll(user);
      const fields = {
        firstName: "Имя2", lastName: "Фамилия2", groupName: "9-В", birthDate: "2010-02-03", phone: "+7 999", telegram: "@tg",
        avatarUrl: "data:image/png;base64,iVBORw0KGgo=", twoFactorEnabled: true, role: "STAFF" as const, isActive: false,
      };

      const result = await repo.update(user.id, { email: "all2@primakov.school", ...fields });
      const stored = (await repo.findById(user.id)).value!;
      const cleared = await repo.update(user.id, { groupName: "", birthDate: "", phone: "", telegram: "", avatarUrl: "" });

      expect(result.isSuccess).toBe(true);
      expect(stored.email.value).toBe("all2@primakov.school");
      expect(stored).toMatchObject(fields);
      const { groupName, birthDate, phone, telegram, avatarUrl } = cleared.value;
      expect([groupName, birthDate, phone, telegram, avatarUrl].every((value) => !value)).toBe(true);
    });

    it("роль не совпала с ожидаемой — USER_ROLE_CHANGED, строка не меняется", async () => {
      const user = makeUser("stale@primakov.school", { role: "ADMIN" });
      await saveAll(user);

      const result = await repo.update(user.id, { firstName: "Пётр", role: "TEACHER" }, "STUDENT");

      expect(result.error).toBe(USER_ROLE_CHANGED);
      expect((await repo.findById(user.id)).value).toMatchObject({ firstName: "Иван", role: "ADMIN" });
    });

    it("занятый email — Result.fail без частичных изменений", async () => {
      const user = makeUser("first@primakov.school");
      await saveAll(user, makeUser("taken@primakov.school"));

      const result = await repo.update(user.id, { email: "taken@primakov.school", role: "TEACHER", isActive: false });

      expect(result.error).toBe(USER_EMAIL_TAKEN);
      expect((await repo.findById(user.id)).value).toMatchObject({ role: "STUDENT", isActive: true });
    });

    it("save роль не пишет", async () => {
      const user = makeUser("role@primakov.school");
      await saveAll(user);
      user.role = "ADMIN";
      await saveAll(user);

      expect((await repo.findById(user.id)).value?.role).toBe("STUDENT");
    });

    it("удалённый или несуществующий пользователь — Result.fail, строка не меняется", async () => {
      const user = makeUser("gone@primakov.school");
      await saveAll(user);
      await repo.delete(user.id);

      expect((await repo.update(user.id, { firstName: "Пётр" })).error).toBe("User not found");
      expect((await repo.update(randomUUID(), { firstName: "Пётр" })).error).toBe("User not found");
      const { rows } = await db.pool.query("SELECT first_name FROM users WHERE id = $1", [user.id]);
      expect(rows[0].first_name).toBe("Иван");
    });
  });

  describe("BE-136: последний активный SUPERADMIN", () => {
    async function activeSuperadmins(): Promise<number> {
      const { rows } = await db.pool.query(
        "SELECT COUNT(*)::int AS n FROM users WHERE role = 'SUPERADMIN' AND is_active AND deleted_at IS NULL"
      );
      return rows[0].n;
    }

    it("нельзя удалить, заблокировать или понизить последнего; заблокированный SUPERADMIN не в счёт", async () => {
      const root = makeUser("root@primakov.school", { role: "SUPERADMIN" });
      const blocked = makeUser("blocked-root@primakov.school", { role: "SUPERADMIN", isActive: false });
      await saveAll(root, blocked);

      const results = [
        await repo.delete(root.id),
        await repo.setActive(root.id, false),
        await repo.update(root.id, { role: "ADMIN" }),
      ];

      for (const result of results) {
        expect(result.isFailure).toBe(true);
        expect(result.error).toBe(LAST_SUPERADMIN);
      }
      expect((await repo.findById(root.id)).value).toMatchObject({ role: "SUPERADMIN", isActive: true });
    });

    it("при двух активных одного можно удалить, заблокировать и понизить", async () => {
      const [a, b, c] = ["a", "b", "c"].map((n) => makeUser(`${n}-root@primakov.school`, { role: "SUPERADMIN" }));
      const keeper = makeUser("keeper@primakov.school", { role: "SUPERADMIN" });
      await saveAll(a, b, c, keeper);

      expect((await repo.delete(a.id)).isSuccess).toBe(true);
      expect((await repo.setActive(b.id, false)).isSuccess).toBe(true);
      expect((await repo.update(c.id, { role: "ADMIN" })).isSuccess).toBe(true);
      expect(await activeSuperadmins()).toBe(1);
    });

    it("две параллельные операции над двумя последними: одна проходит, один SUPERADMIN остаётся", async () => {
      for (const [first, second] of [
        ["delete", "delete"],
        ["setActive", "update"],
      ] as const) {
        await db.truncateAll();
        const a = makeUser("a-root@primakov.school", { role: "SUPERADMIN" });
        const b = makeUser("b-root@primakov.school", { role: "SUPERADMIN" });
        await saveAll(a, b);
        const run = (op: "delete" | "setActive" | "update", id: string) =>
          op === "delete" ? repo.delete(id) : op === "setActive" ? repo.setActive(id, false) : repo.update(id, { role: "ADMIN" });

        const results = await Promise.all([run(first, a.id), run(second, b.id)]);

        expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
        expect(results.find((r) => r.isFailure)?.error).toBe(LAST_SUPERADMIN);
        expect(await activeSuperadmins()).toBe(1);
      }
    });
  });

  it("truncateAll стирает созданные тестом данные", async () => {
    await saveAll(makeUser("temp@primakov.school"));

    await db.truncateAll();
    const found = await repo.findByEmail("temp@primakov.school");

    expect(found.isSuccess).toBe(true);
    expect(found.value).toBeNull();
  });
});
