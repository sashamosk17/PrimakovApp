/**
 * Демо-данные для демо-стенда (BE-07a, BE-07b): учётки с известным паролем, меню, расписание, сторис.
 * Запускается только при DEMO_MODE=true — `npm run seed:demo` (src/cli/seedDemo.ts).
 * В production миграция 033 отключает эти пароли, BE-08 не даёт серверу стартовать с ними.
 * Каждый запуск намеренно возвращает учёткам DEMO_ACCOUNTS демо-пароль, роль и активность
 * (даже если пароль сменили или учётку удалили), а всем учёткам, отключённым миграцией 033, — демо-пароль.
 */
import fs from "fs";
import path from "path";
import { Pool, PoolClient } from "pg";
import { ImportIndoorPackageUseCase } from "../../../application/campus/ImportIndoorPackageUseCase";
import { Role } from "../../../shared/types";
import { runMigrations } from "../migrations/migrationRunner";
import { PostgresIndoorMapRepository } from "../postgres/PostgresIndoorMapRepository";
import { DemoAccountIds, DemoContentSummary, seedDemoContent } from "./demoContent";
import { moscowDate } from "./demoDates";

import { DEMO_PASSWORD, DEMO_PASSWORD_HASH } from "./demoPassword";

export { DEMO_PASSWORD, DEMO_PASSWORD_HASH };
/** Значение, которым миграция 033 заменила демо-хеш. */
export const DISABLED_DEMO_PASSWORD_HASH = "!disabled-demo-password";
export const DEMO_MODE_REQUIRED = "Демо-данные создаются только при DEMO_MODE=true";
export const DEMO_EMAIL_TAKEN = "Демо-email занят другой учёткой, демо-данные не созданы";
/** Ключ CLI для баз, где демо-учётки заведены до сидов и имеют другие id. */
export const USE_EXISTING_ACCOUNTS_FLAG = "--use-existing-accounts";
// ключ advisory lock демо-сида; отличается от MIGRATION_LOCK_ID раннера миграций
const DEMO_SEED_LOCK_KEY = 7_201_001;

export interface DemoAccount {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly groupName: string | null;
}

/** Учётки из сида 007 (те же id и email); названия классов — как после миграции 023. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", email: "ivan.petrov@primakov.school", firstName: "Иван", lastName: "Петров", role: "STUDENT", groupName: "10-А" },
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12", email: "maria.sokolova@primakov.school", firstName: "Мария", lastName: "Соколова", role: "STUDENT", groupName: "10-А" },
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13", email: "aleksei.smirnov@primakov.school", firstName: "Алексей", lastName: "Смирнов", role: "STUDENT", groupName: "11-А" },
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a21", email: "teacher.ivanov@primakov.school", firstName: "Иван", lastName: "Иванов", role: "TEACHER", groupName: null },
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22", email: "teacher.sidorov@primakov.school", firstName: "Виктор", lastName: "Сидоров", role: "TEACHER", groupName: null },
  { id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a31", email: "admin@primakov.school", firstName: "Администратор", lastName: "Примаков", role: "ADMIN", groupName: null },
];

/** Вымышленные отчества всех учителей сидов 007 и 023 (BE-304), ключ — начало email до «@». */
export const DEMO_MIDDLE_NAMES: Readonly<Record<string, string>> = {
  "teacher.ivanov": "Петрович", "teacher.sidorov": "Алексеевич",
  "elena.sokolova": "Андреевна", "mikhail.vinogradov": "Сергеевич", "olga.kuznetsova": "Викторовна",
  "sergey.polyakov": "Николаевич", "tatiana.voronina": "Павловна", "anna.kovaleva": "Дмитриевна",
  "victor.sidorov": "Олегович", "natalia.belova": "Игоревна", "evgeniy.orlov": "Борисович",
  "marina.chernova": "Юрьевна", "dmitriy.smirnov": "Александрович", "irina.vasilieva": "Михайловна",
  "konstantin.lebedev": "Ильич", "svetlana.zhukova": "Романовна", "artyom.kozlov": "Денисович",
  "yulia.morozova": "Евгеньевна", "alexander.davydov": "Львович", "elizabeth.clark": "Джеймсовна",
  "olga.novikova": "Степановна", "denis.tarasov": "Владимирович", "ivan.ivanov": "Максимович",
  "gleb.nikolaev": "Аркадьевич", "polina.zaytseva": "Константиновна", "roman.fedorov": "Валерьевич",
  "vadim.stepanov": "Григорьевич", "marina.karpova": "Анатольевна", "igor.matveev": "Васильевич",
};

export interface DemoSeedOptions {
  /** Брать уже существующую учётку с демо-email, если роль совпадает; её id сохраняется. */
  readonly useExistingAccounts?: boolean;
}

export interface DemoSeedSummary extends DemoAccountsSummary, DemoContentSummary {
  /** Помещения с номером на опубликованных демо-планах. */
  readonly indoorRooms: number;
}

interface DemoAccountsSummary {
  /** Демо-учётки из DEMO_ACCOUNTS, созданные или приведённые к демо-состоянию. */
  readonly accounts: number;
  /** Прочие учётки сидов 007/023, которым возвращён демо-пароль после миграции 033. */
  readonly restored: number;
}

// Обновляется только строка с тем же id, что в сиде 007: чужая учётка с демо-email не перезаписывается.
// $8 (useExistingAccounts) разрешает другой id, но не другую роль: известный пароль не должен достаться чужому.
// Токены отзываются только при смене хеша, поэтому повторный запуск не разлогинивает демо-пользователей.
const UPSERT_ACCOUNT = `
  INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW(), NOW())
  ON CONFLICT (email) DO UPDATE SET
    password_hash = EXCLUDED.password_hash,
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    role = EXCLUDED.role,
    group_name = EXCLUDED.group_name,
    is_active = true,
    deleted_at = NULL,
    must_change_password = false,
    temp_password_expires_at = NULL,
    password_changed_at = CASE WHEN users.password_hash IS DISTINCT FROM EXCLUDED.password_hash
                               THEN NOW() ELSE users.password_changed_at END,
    updated_at = NOW()
  WHERE users.id = EXCLUDED.id OR ($8::boolean AND users.role = EXCLUDED.role)
  RETURNING id`;

const RESTORE_DISABLED = `
  UPDATE users SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW()
  WHERE password_hash = $2 AND deleted_at IS NULL`;

// Введённое в панели отчество не перезаписывается
const FILL_MIDDLE_NAMES = `
  UPDATE users u SET middle_name = demo.middle_name, updated_at = NOW()
  FROM unnest($1::text[], $2::text[]) AS demo(email, middle_name)
  WHERE u.email = demo.email AND u.role = 'TEACHER' AND u.middle_name IS NULL AND u.deleted_at IS NULL`;

async function upsertDemoAccounts(
  client: PoolClient,
  useExistingAccounts: boolean
): Promise<{ summary: DemoAccountsSummary; ids: DemoAccountIds }> {
  const ids = new Map<string, string>();
  for (const a of DEMO_ACCOUNTS) {
    const upserted = await client.query(UPSERT_ACCOUNT, [a.id, a.email, DEMO_PASSWORD_HASH, a.firstName, a.lastName, a.role, a.groupName, useExistingAccounts]);
    if (upserted.rowCount === 0) {
      const hint = useExistingAccounts ? "роль не совпадает" : `если это прежняя демо-учётка, добавьте ${USE_EXISTING_ACCOUNTS_FLAG}`;
      throw new Error(`${DEMO_EMAIL_TAKEN}: ${a.email} (${hint})`);
    }
    ids.set(a.email, upserted.rows[0].id);
  }
  await client.query(FILL_MIDDLE_NAMES, [Object.keys(DEMO_MIDDLE_NAMES).map((name) => `${name}@primakov.school`), Object.values(DEMO_MIDDLE_NAMES)]);
  const restored = await client.query(RESTORE_DISABLED, [DEMO_PASSWORD_HASH, DISABLED_DEMO_PASSWORD_HASH]);
  return { summary: { accounts: DEMO_ACCOUNTS.length, restored: restored.rowCount ?? 0 }, ids };
}

/** Публикует вымышленные планы этажей. Повторный запуск с тем же файлом ничего не меняет. */
async function publishDemoIndoor(pool: Pool): Promise<number> {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(__dirname, "demoIndoor.json"), "utf-8"));
  const result = await new ImportIndoorPackageUseCase(new PostgresIndoorMapRepository(pool)).execute(raw, { publish: true, dryRun: false, demoMode: true });
  if (result.isFailure) throw new Error(`Демо-планы не опубликованы: ${result.error}`);
  if (!result.value.ok) {
    const errors = result.value.issues.filter((issue) => issue.severity === "error").map((issue) => `${issue.path}: ${issue.message}`);
    throw new Error(`Демо-планы не опубликованы: ${errors.slice(0, 5).join("; ")}`);
  }
  return result.value.content.rooms;
}

const DEMO_GROUPS: readonly string[] = [
  ...new Set(DEMO_ACCOUNTS.flatMap((a) => (a.role === "STUDENT" && a.groupName ? [a.groupName] : []))),
];

/**
 * Приводит схему к актуальной и создаёт демо-учётки, меню, расписание, сторис и планы этажей. Идемпотентен.
 * Без demoMode бросает ошибку, не обращаясь к БД.
 * today (YYYY-MM-DD) — первый день меню и расписания, по умолчанию сегодня по Москве.
 */
export async function seedDemo(
  pool: Pool,
  demoMode: boolean,
  today: string = moscowDate(new Date()),
  options: DemoSeedOptions = {}
): Promise<DemoSeedSummary> {
  if (!demoMode) {
    throw new Error(DEMO_MODE_REQUIRED);
  }
  await runMigrations(pool);

  const content = await seedAccountsAndContent(pool, today, options);
  // Отдельной транзакцией: у импорта планов своя блокировка
  return { ...content, indoorRooms: await publishDemoIndoor(pool) };
}

async function seedAccountsAndContent(pool: Pool, today: string, options: DemoSeedOptions): Promise<Omit<DemoSeedSummary, "indoorRooms">> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // дубли меню и расписаний отсекают уникальные индексы (миграция 045), а блокировка ставит
    // одновременные запуски в очередь: каждый видит результат предыдущего целиком
    await client.query("SELECT pg_advisory_xact_lock($1)", [DEMO_SEED_LOCK_KEY]);
    const accounts = await upsertDemoAccounts(client, options.useExistingAccounts ?? false);
    const summary = { ...accounts.summary, ...(await seedDemoContent(client, today, DEMO_GROUPS, accounts.ids)) };
    await client.query("COMMIT");
    return summary;
  } catch (error) {
    // сбой ROLLBACK (обрыв соединения) не должен скрыть исходную ошибку
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
