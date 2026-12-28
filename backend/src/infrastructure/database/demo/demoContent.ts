/**
 * Демо-меню, расписание и сторис (BE-07b). Вызывается только из seedDemo().
 * Меню и расписание добавляются лишь туда, где на эту дату ещё ничего нет,
 * поэтому сиды миграций и правки из админки не дублируются и не перезаписываются.
 * Исключение — занятия «Демо: …» с кабинетами на плане: их получает и существующее расписание.
 */
import { linkDish } from "../postgres/linkDish";
import { PoolClient } from "pg";
import { addDays } from "./demoDates";

const MENU_DAYS = 7;
const SCHEDULE_DAYS = 14;

/** [название, калории, вес в граммах, цена, аллергены] */
type Dish = readonly [name: string, calories: number, weight: number, price: number, allergens: readonly string[], composition: string];

const MENU: Readonly<Record<string, readonly Dish[]>> = {
  BREAKFAST: [
    ["Овсяная каша", 250, 300, 120, ["молоко", "глютен"], "Овсяные хлопья, молоко, сливочное масло, сахар, соль"],
    ["Омлет с сыром", 320, 200, 150, ["яйца", "молоко"], "Яйца, молоко, сыр, сливочное масло, соль"],
  ],
  LUNCH: [
    ["Борщ украинский", 180, 350, 160, ["молоко"], "Свёкла, капуста, картофель, морковь, лук, томатная паста, говядина, сметана"],
    ["Куриная грудка гриль", 320, 300, 280, [], "Куриное филе, растительное масло, чеснок, паприка, соль"],
    ["Компот из сухофруктов", 80, 250, 50, [], "Вода, яблоки, груши, чернослив, изюм, сахар"],
  ],
  DINNER: [
    ["Рыба запеченная", 240, 250, 260, ["рыба"], "Филе трески, лимон, растительное масло, укроп, соль"],
    ["Овощное рагу", 150, 300, 140, [], "Кабачок, картофель, морковь, болгарский перец, помидоры, лук"],
  ],
  SNACK: [
    ["Фруктовый салат", 120, 200, 130, [], "Яблоко, банан, апельсин, виноград"],
    ["Сэндвич с индейкой", 280, 180, 170, ["глютен"], "Пшеничный хлеб, индейка, огурец, помидор, листья салата"],
  ],
};

/** email демо-учётки → её id в этой базе: он может отличаться от id в сиде 007. */
export type DemoAccountIds = ReadonlyMap<string, string>;

const MATH_TEACHER = "teacher.ivanov@primakov.school";
const SCIENCE_TEACHER = "teacher.sidorov@primakov.school";

/** предмет → [email учителя, кабинет, этаж] */
const SUBJECTS: Readonly<Record<string, readonly [string, string, number]>> = {
  "Математика": [MATH_TEACHER, "305", 3],
  "История": [MATH_TEACHER, "404", 4],
  "Литература": [MATH_TEACHER, "202", 2],
  "Информатика": [MATH_TEACHER, "501", 5],
  "Русский язык": [SCIENCE_TEACHER, "201", 2],
  "Физика": [SCIENCE_TEACHER, "102", 1],
  "Химия": [SCIENCE_TEACHER, "103", 1],
  "Английский язык": [SCIENCE_TEACHER, "303", 3],
};

/** Занятия в кабинетах с планом: [предмет, email учителя, начало, конец, корпус, кабинет, этаж]. */
const INDOOR_LESSONS: readonly (readonly [string, string, string, string, string, string, number])[] = [
  ["Демо: робототехника", MATH_TEACHER, "14:45", "15:30", "DEMO-1", "205", 2],
  ["Демо: хореография", SCIENCE_TEACHER, "15:45", "16:30", "DEMO-3", "150", 1],
];

/** Ещё одно занятие в день, с понедельника по субботу: чтобы расписание кабинетов отличалось по дням. */
const INDOOR_CLUBS: readonly (typeof INDOOR_LESSONS)[number][] = [
  ["Демо: разговорный клуб", MATH_TEACHER, "16:45", "17:30", "DEMO-1", "101", 1],
  ["Демо: физический практикум", SCIENCE_TEACHER, "16:45", "17:30", "DEMO-3", "120", 1],
  ["Демо: программирование роботов", MATH_TEACHER, "16:45", "17:30", "DEMO-1", "205", 2],
  ["Демо: лекторий", MATH_TEACHER, "16:45", "17:30", "DEMO-3", "240", 2],
  ["Демо: арт-мастерская", SCIENCE_TEACHER, "16:45", "17:30", "DEMO-3", "350", 3],
  ["Демо: соревнования роботов", MATH_TEACHER, "16:45", "17:30", "DEMO-1", "205", 2],
];

/** Уроки по дням, с понедельника по субботу. */
const WEEK: readonly (readonly string[])[] = [
  ["Математика", "Русский язык", "История", "Физика", "Информатика"],
  ["Английский язык", "Математика", "Химия", "Литература"],
  ["Физика", "История", "Математика", "Русский язык", "Английский язык"],
  ["Химия", "Литература", "Информатика", "Физика", "Математика"],
  ["Русский язык", "Английский язык", "История", "Химия"],
  ["Математика", "Информатика", "Литература"],
];

const SLOTS: readonly (readonly [string, string])[] = [
  ["09:00", "09:45"], ["10:00", "10:45"], ["11:00", "11:45"], ["12:45", "13:30"], ["13:45", "14:30"],
];

// Заголовки отличаются от сторис из миграций 011, 017 и 029
const STORIES: readonly (readonly [string, string, string])[] = [
  ["d0000000-0000-4000-8000-000000000001", "Демо: неделя науки", "Открытые лекции и лабораторные в кабинетах физики и химии."],
  ["d0000000-0000-4000-8000-000000000002", "Демо: школьный спорт", "Открыта запись в секции баскетбола и волейбола."],
  ["d0000000-0000-4000-8000-000000000003", "Демо: выход в музей", "Запись на экскурсию у классного руководителя."],
];
const STORY_AUTHOR = "admin@primakov.school";

// Пословицы: без риска приписать цитату не тому автору
const QUOTES: readonly (readonly [string, string])[] = [
  ["d1000000-0000-4000-8000-000000000001", "Век живи — век учись."],
  ["d1000000-0000-4000-8000-000000000002", "Повторение — мать учения."],
  ["d1000000-0000-4000-8000-000000000003", "Терпение и труд всё перетрут."],
  ["d1000000-0000-4000-8000-000000000004", "Семь раз отмерь — один раз отрежь."],
  ["d1000000-0000-4000-8000-000000000005", "Глаза боятся, а руки делают."],
  ["d1000000-0000-4000-8000-000000000006", "Не ошибается тот, кто ничего не делает."],
];

function accountId(ids: DemoAccountIds, email: string): string {
  const id = ids.get(email);
  if (!id) throw new Error(`Нет демо-учётки ${email}`);
  return id;
}

async function seedMenus(client: PoolClient, today: string): Promise<number> {
  let created = 0;
  for (let offset = 0; offset < MENU_DAYS; offset++) {
    const date = addDays(today, offset);
    for (const [mealType, dishes] of Object.entries(MENU)) {
      const menu = await client.query(
        `INSERT INTO canteen_menu (id, date, meal_type, is_active)
         VALUES (gen_random_uuid(), $1, $2, true)
         ON CONFLICT (date, meal_type) DO NOTHING
         RETURNING id`,
        [date, mealType]
      );
      if (menu.rows.length === 0) continue;
      created++;
      for (const [order, [name, calories, weight, price, allergens, composition]] of dishes.entries()) {
        const dishId = await linkDish(client, { name, calories, weight, price, allergens, description: composition });
        await client.query(
          `INSERT INTO menu_items (id, menu_id, name, category, calories, weight, price, allergens, display_order, description, dish_id)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [menu.rows[0].id, name, mealType, calories, weight, price, allergens, order + 1, composition, dishId]
        );
      }
    }
  }
  return created;
}

async function insertLessons(client: PoolClient, scheduleId: string, subjects: readonly string[], ids: DemoAccountIds): Promise<void> {
  for (const [index, subject] of subjects.entries()) {
    const [teacher, room, floor] = SUBJECTS[subject];
    const [start, end] = SLOTS[index];
    await client.query(
      `INSERT INTO lessons (id, schedule_id, subject, teacher_id, start_time, end_time, room_number, room_building, floor, has_homework)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'A', $7, $8)`,
      [scheduleId, subject, accountId(ids, teacher), start, end, room, floor, index % 2 === 0]
    );
  }
}

/**
 * Добавляет занятия с планом и в уже существующее расписание. Прежнее демо-занятие в то же время обновляется:
 * после смены планов его кабинета может уже не быть. Остальные уроки не трогает.
 */
async function seedIndoorLessons(client: PoolClient, group: string, date: string, ids: DemoAccountIds): Promise<void> {
  const club = INDOOR_CLUBS[new Date(`${date}T00:00:00Z`).getUTCDay() - 1];
  for (const [subject, teacher, start, end, building, room, floor] of [...INDOOR_LESSONS, club]) {
    const lesson = [group, date, start, subject, accountId(ids, teacher), end, room, building, floor];
    const updated = await client.query(
      `UPDATE lessons l SET subject = $4, teacher_id = $5, end_time = $6, room_number = $7, room_building = $8, floor = $9
         FROM schedules s
        WHERE s.id = l.schedule_id AND s.group_id = $1 AND s.date = $2 AND l.start_time = $3
          AND l.subject LIKE 'Демо: %' AND l.room_building LIKE 'DEMO-%'`,
      lesson
    );
    if (updated.rowCount) continue;
    await client.query(
      `INSERT INTO lessons (id, schedule_id, subject, teacher_id, start_time, end_time, room_number, room_building, floor, has_homework)
       SELECT gen_random_uuid(), s.id, $4, $5, $3, $6, $7, $8, $9, false FROM schedules s WHERE s.group_id = $1 AND s.date = $2`,
      lesson
    );
  }
}

async function seedSchedules(client: PoolClient, today: string, groups: readonly string[], ids: DemoAccountIds): Promise<number> {
  let created = 0;
  for (let offset = 0; offset < SCHEDULE_DAYS; offset++) {
    const date = addDays(today, offset);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (weekday === 0) continue;
    for (const group of groups) {
      const schedule = await client.query(
        `INSERT INTO schedules (id, group_id, date)
         VALUES (gen_random_uuid(), $1, $2)
         ON CONFLICT (group_id, date) DO NOTHING
         RETURNING id`,
        [group, date]
      );
      if (schedule.rows.length > 0) {
        created++;
        await insertLessons(client, schedule.rows[0].id, WEEK[weekday - 1], ids);
      }
      await seedIndoorLessons(client, group, date, ids);
    }
  }
  return created;
}

// Сторис живут 72 часа, поэтому повторный запуск продлевает их, а не создаёт новые
async function seedStories(client: PoolClient, ids: DemoAccountIds): Promise<number> {
  const authorId = accountId(ids, STORY_AUTHOR);
  for (const [id, title, description] of STORIES) {
    await client.query(
      `INSERT INTO stories (id, title, description, content, author_id, created_at, expires_at)
       VALUES ($1, $2, $3::text, $3::text, $4, NOW(), NOW() + INTERVAL '72 hours')
       ON CONFLICT (id) DO UPDATE SET expires_at = EXCLUDED.expires_at, deleted_at = NULL, updated_at = NOW()`,
      [id, title, description, authorId]
    );
  }
  return STORIES.length;
}

// Правку администратора повторный запуск не затирает
async function seedQuotes(client: PoolClient): Promise<number> {
  let created = 0;
  for (const [id, text] of QUOTES) {
    const result = await client.query(
      "INSERT INTO quotes (id, text, author) VALUES ($1, $2, 'Русская пословица') ON CONFLICT (id) DO NOTHING",
      [id, text]
    );
    created += result.rowCount ?? 0;
  }
  return created;
}

export interface DemoContentSummary {
  /** Созданные меню (дата + приём пищи). */
  readonly menus: number;
  /** Созданные расписания (класс + дата). */
  readonly schedules: number;
  /** Созданные или продлённые сторис. */
  readonly stories: number;
  /** Добавленные цитаты «Мысли дня». */
  readonly quotes: number;
}

export async function seedDemoContent(
  client: PoolClient,
  today: string,
  groups: readonly string[],
  ids: DemoAccountIds
): Promise<DemoContentSummary> {
  const menus = await seedMenus(client, today);
  const schedules = await seedSchedules(client, today, groups, ids);
  const stories = await seedStories(client, ids);
  const quotes = await seedQuotes(client);
  return { menus, schedules, stories, quotes };
}
