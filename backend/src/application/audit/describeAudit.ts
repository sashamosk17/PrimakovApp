import { AuditLogEntry, AuditSubject, AuditSubjectKind } from "../../domain/repositories/IAuditRepository";

/** Журнал словами: кто читает его, не знает кодов действий, перечислений и id. */

export type AuditLanguage = "ru" | "en";

export interface AuditText {
  actionText: string;
  objectText: string;
  changesText: string;
}

type Pair = readonly [ru: string, en: string];
const pick = (pair: Pair, language: AuditLanguage) => pair[language === "ru" ? 0 : 1];

/** `CREATE_X`, `UPDATE_X`, `DELETE_X`: «Создание пользователя» / «User creation». */
const ENTITIES: Record<string, { of: string; en: string; name: Pair }> = {
  USER: { of: "пользователя", en: "User", name: ["Пользователь", "User"] },
  SCHEDULE: { of: "расписания", en: "Schedule", name: ["Расписание", "Schedule"] },
  CANTEEN: { of: "меню столовой", en: "Canteen menu", name: ["Столовая", "Canteen"] },
  SUBJECT: { of: "предмета", en: "Subject", name: ["Предмет", "Subject"] },
  TEACHER_SUBJECT: { of: "предмета учителя", en: "Teacher subject", name: ["Предмет учителя", "Teacher subject"] },
  REQUEST: { of: "заявки", en: "Request", name: ["Заявка", "Request"] },
  RATING: { of: "отзыва", en: "Review", name: ["Отзыв", "Review"] },
  ANNOUNCEMENT: { of: "объявления", en: "Announcement", name: ["Объявление", "Announcement"] },
  STORY: { of: "истории", en: "Story", name: ["История", "Story"] },
  QUOTE: { of: "цитаты", en: "Quote", name: ["Мысль дня", "Quote of the day"] },
  SURVEY: { of: "опроса СОП", en: "Teaching survey", name: ["Опрос СОП", "Teaching survey"] },
  HOUSE: { of: "баллов Дома", en: "House points", name: ["Лига Домов", "House League"] },
  BOARDING: { of: "записи пансиона", en: "Boarding record", name: ["Пансион", "Boarding"] },
  GRADE: { of: "оценки", en: "Grade", name: ["Оценки", "Grades"] },
  DEADLINE: { of: "дедлайна", en: "Deadline", name: ["Дедлайн", "Deadline"] },
  CAMPUS_MAP: { of: "плана карты", en: "Map plan", name: ["Карта", "Map"] },
  SYSTEM: { of: "настроек", en: "Settings", name: ["Система", "System"] },
};

const VERBS: Record<string, Pair> = {
  CREATE: ["Создание", "creation"],
  UPDATE: ["Изменение", "update"],
  DELETE: ["Удаление", "deletion"],
};

const ACTIONS: Record<string, Pair> = {
  RESET_USER_PASSWORD: ["Сброс пароля пользователя", "User password reset"],
  UPLOAD_STORY_MUSIC: ["Загрузка музыки для историй", "Story music upload"],
  REQUEST_STATUS_CHANGED: ["Смена статуса заявки", "Request status change"],
  SLA_BREACH_DETECTED: ["Просрочена заявка", "Request overdue"],
  LEAVE_REQUEST_STATUS_CHANGED: ["Решение по заявке на выезд", "Leave request decision"],
  BOARDING_CURFEW_VIOLATION: ["Нарушение комендантского часа", "Curfew violation"],
  BOARDING_DEPARTURE_MARKED: ["Отметка об отъезде", "Departure mark"],
  BOARDING_DEPARTURES_EXPORTED: ["Выгрузка отметок пансиона", "Boarding marks export"],
  AUDIT_LOG_EXPORTED: ["Выгрузка журнала действий", "Activity log export"],
};

/** Удаления, у которых сущность маршрута шире удалённого. */
const DELETE_ACTIONS: Array<[RegExp, Pair]> = [
  [/\/schedules\/[^/]+\/lessons\/[^/]+$/, ["Удаление урока", "Lesson deletion"]],
  [/\/canteen\/items\/[^/]+$/, ["Удаление блюда", "Dish deletion"]],
  [/\/canteen\/presets\/[^/]+$/, ["Удаление готового меню", "Menu preset deletion"]],
  [/\/canteen\/dishes\/[^/]+$/, ["Удаление блюда из списка", "Dish removal from the list"]],
  [/\/surveys\/questions\/[^/]+$/, ["Удаление вопроса СОП из пула", "Teaching survey question removal"]],
];

/** POST, которые не создание: определяются по концу пути запроса. */
const ROUTE_ACTIONS: Array<[RegExp, Pair]> = [
  [/\/schedules\/lessons$/, ["Добавление урока", "Lesson creation"]],
  [/\/users\/import(\/|$)/, ["Импорт пользователей", "User import"]],
  [/\/grades\/import$/, ["Импорт оценок", "Grade import"]],
  [/\/stories\/import$/, ["Импорт историй", "Story import"]],
  [/\/quotes\/import$/, ["Импорт цитат", "Quote import"]],
  [/\/houses?\/import$/, ["Импорт баллов Лиги", "House points import"]],
  [/\/campus\/import$/, ["Загрузка плана карты", "Map plan upload"]],
  [/\/surveys\/[^/]+\/publish$/, ["Открытие результатов СОП учителям", "Teaching survey results release"]],
  [/\/surveys\/[^/]+\/comments\/[^/]+$/, ["Скрытие или показ комментария СОП", "Teaching survey comment visibility"]],
  [/\/surveys\/questions$/, ["Добавление вопроса СОП в пул", "Teaching survey question creation"]],
  [/\/surveys\/questions\/[^/]+$/, ["Изменение вопроса СОП в пуле", "Teaching survey question update"]],
  [/\/publish$/, ["Публикация плана карты", "Map plan publication"]],
  [/\/rollback$/, ["Откат плана карты", "Map plan rollback"]],
  [/\/canteen\/dishes$/, ["Добавление блюда", "Dish creation"]],
  [/\/canteen\/dishes\/photo$/, ["Загрузка фото блюда", "Dish photo upload"]],
  [/\/canteen\/dishes\/[^/]+$/, ["Изменение блюда", "Dish update"]],
  [/\/canteen\/import$/, ["Импорт меню столовой", "Canteen menu import"]],
  [/\/canteen\/presets$/, ["Создание готового меню", "Menu preset creation"]],
  [/\/canteen\/presets\/[^/]+$/, ["Изменение готового меню", "Menu preset update"]],
  [/\/canteen\/weeks\/assign$/, ["Расстановка готовых меню по неделям", "Menu presets assignment to weeks"]],
  [/\/canteen\/weeks\/[^/]+$/, ["Изменение меню недели", "Week menu update"]],
  [/\/copy-week$/, ["Копирование недели меню", "Menu week copy"]],
  [/\/substitute$/, ["Замена на уроке", "Lesson substitution"]],
  [/\/homework$/, ["Домашнее задание урока", "Lesson homework"]],
  [/\/award$/, ["Начисление баллов Дому", "House points award"]],
];

const OUTCOMES: Array<[prefix: string, label: Pair]> = [
  ["FAILED_", ["Не удалось", "Failed"]],
  ["UNCONFIRMED_", ["Исход неизвестен", "Outcome unknown"]],
];

function baseActionText(action: string, path: string, language: AuditLanguage): string {
  if (ACTIONS[action]) return pick(ACTIONS[action], language);
  const routes = action.startsWith("DELETE_") ? DELETE_ACTIONS : ROUTE_ACTIONS;
  const route = routes.find(([pattern]) => pattern.test(path));
  if (route) return pick(route[1], language);
  const [verb, ...rest] = action.split("_");
  const entity = ENTITIES[rest.join("_")];
  if (!VERBS[verb] || !entity) return pick(["Другое действие", "Other action"], language);
  return language === "ru" ? `${VERBS[verb][0]} ${entity.of}` : `${entity.en} ${VERBS[verb][1]}`;
}

/** В списке фильтра пути нет, а под одним кодом бывают разные действия: подпись называет их все. */
const FILTER_LABELS: Record<string, Pair> = {
  CREATE_USER: ["Создание и импорт пользователей", "User creation and import"],
  CREATE_GRADE: ["Импорт оценок", "Grade import"],
  CREATE_STORY: ["Создание и импорт историй", "Story creation and import"],
  CREATE_QUOTE: ["Создание и импорт цитат", "Quote creation and import"],
  CREATE_HOUSE: ["Начисление и импорт баллов Дома", "House points award and import"],
  CREATE_SCHEDULE: ["Добавление в расписание", "Schedule additions"],
  CREATE_CAMPUS_MAP: ["Загрузка, публикация и откат плана карты", "Map plan upload, publication and rollback"],
  CREATE_CANTEEN: ["Столовая: добавление, расстановка и импорт меню", "Canteen: menu additions, assignment and import"],
  CREATE_SURVEY: ["Создание опросов и вопросов СОП, открытие результатов", "Teaching survey and question creation, results release"],
  DELETE_CANTEEN: ["Удаление из меню столовой", "Canteen menu deletion"],
  DELETE_SCHEDULE: ["Удаление из расписания", "Schedule deletion"],
};

export function describeFilterAction(code: string, language: AuditLanguage): string {
  return FILTER_LABELS[code] ? pick(FILTER_LABELS[code], language) : describeAction(code, language);
}

export function describeAction(action: string, language: AuditLanguage, path = ""): string {
  const outcome = OUTCOMES.find(([prefix]) => action.startsWith(prefix));
  if (!outcome) return baseActionText(action, path, language);
  const text = baseActionText(action.slice(outcome[0].length), path, language);
  return `${pick(outcome[1], language)}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

const SUBJECTS: Record<AuditSubjectKind, Pair> = {
  USER: ["Пользователь", "User"],
  REQUEST: ["Заявка", "Request"],
  LEAVE_REQUEST: ["Выезд ученика", "Leave of student"],
  DEPARTURE: ["Отъезд ученика", "Departure of student"],
  CHECKIN: ["Отметка ученика", "Check-in of student"],
  ANNOUNCEMENT: ["Объявление", "Announcement"],
  STORY: ["История", "Story"],
  QUOTE: ["Цитата", "Quote"],
  SUBJECT: ["Предмет", "Subject"],
  DISH: ["Блюдо", "Dish"],
  MENU: ["Меню на", "Menu for"],
  PRESET: ["Готовое меню", "Menu preset"],
  SURVEY: ["Опрос", "Survey"],
  LESSON: ["Урок", "Lesson"],
  SCHEDULE: ["Расписание класса", "Schedule of class"],
  RATING: ["Отзыв об учителе", "Review of teacher"],
  HOUSE_POINTS: ["Баллы Дома", "House points"],
  DEADLINE: ["Дедлайн", "Deadline"],
  MAP: ["План карты", "Map plan"],
};

/** Названия записей берутся в кавычки, имена людей и даты — после двоеточия. */
const QUOTED: AuditSubjectKind[] = ["REQUEST", "ANNOUNCEMENT", "STORY", "QUOTE", "SUBJECT", "DISH", "PRESET", "SURVEY", "LESSON", "DEADLINE", "MAP", "HOUSE_POINTS"];
const PLAIN: AuditSubjectKind[] = ["MENU", "SCHEDULE"];

const MEALS: Record<string, Pair> = {
  BREAKFAST: ["завтрак", "breakfast"],
  LUNCH: ["обед", "lunch"],
  DINNER: ["ужин", "dinner"],
  SNACK: ["перекус", "snack"],
};
const HOUSES: Record<string, Pair> = {
  NORTH: ["Север", "North"],
  SOUTH: ["Юг", "South"],
  EAST: ["Восток", "East"],
  WEST: ["Запад", "West"],
};

const DETAIL_LIMIT = 160;
const shorten = (text: string) => (text.length > DETAIL_LIMIT ? `${text.slice(0, DETAIL_LIMIT - 1)}…` : text);

function subjectText({ kind, title, detail }: AuditSubject, language: AuditLanguage): string {
  const label = pick(SUBJECTS[kind], language);
  const name = shorten(title);
  const [open, close] = language === "ru" ? ["«", "»"] : ["“", "”"];
  const head = QUOTED.includes(kind)
    ? `${label} ${open}${name}${close}`
    : PLAIN.includes(kind) ? `${label} ${name}` : `${label}: ${name}`;
  if (!detail) return head;
  const translated = (kind === "MENU" && MEALS[detail]) || (kind === "HOUSE_POINTS" && HOUSES[detail]);
  if (translated) return `${head}, ${pick(translated, language)}`;
  return kind === "REQUEST" ? `${head}: ${shorten(detail)}` : `${head}, ${shorten(detail)}`;
}

function objectText(entry: AuditLogEntry, subjects: Record<string, AuditSubject>, language: AuditLanguage): string {
  const entity = pick((ENTITIES[entry.entity] ?? ENTITIES.SYSTEM).name, language);
  const subject = subjects[entityIdOf(entry) ?? ""];
  const teacher = subjects[teacherIdOf(entry) ?? ""];
  const teacherText = teacher ? `${language === "ru" ? "учитель" : "teacher"} ${teacher.title}` : "";

  if (subject) return [subjectText(subject, language), teacherText].filter(Boolean).join(", ");
  if (!entry.entityId) return teacherText ? `${entity}, ${teacherText}` : entity;
  return `${entity} (${language === "ru" ? "запись удалена" : "record deleted"})`;
}

/** id приходят из URL в любом регистре, а Postgres отдаёт строчные. */
export function entityIdOf(entry: AuditLogEntry): string | undefined {
  return entry.entityId?.toLowerCase();
}

/** Учитель назначения предмета: в `entityId` — только предмет. */
export function teacherIdOf(entry: AuditLogEntry): string | undefined {
  const params = entry.details?.params as { teacherId?: unknown } | undefined;
  return typeof params?.teacherId === "string" ? params.teacherId.toLowerCase() : undefined;
}

const VALUES: Record<string, Pair> = {
  PENDING: ["новая", "new"],
  IN_PROGRESS: ["в работе", "in progress"],
  COMPLETED: ["выполнена", "completed"],
  REJECTED: ["отклонена", "rejected"],
  CANCELLED: ["отменена", "cancelled"],
  APPROVED: ["одобрено", "approved"],
  HIDDEN: ["скрыт", "hidden"],
  PUBLISHED: ["опубликован", "published"],
  LOW: ["низкий", "low"],
  MEDIUM: ["средний", "medium"],
  HIGH: ["высокий", "high"],
  URGENT: ["срочный", "urgent"],
  STUDENT: ["ученик", "student"],
  TEACHER: ["учитель", "teacher"],
  STAFF: ["сотрудник", "staff"],
  ADMIN: ["администратор", "administrator"],
  SUPERADMIN: ["главный администратор", "super administrator"],
};

const FIELDS: Record<string, Pair> = {
  status: ["статус", "status"],
  priority: ["приоритет", "priority"],
  role: ["роль", "role"],
};

const FLAGS: Record<string, { yes: Pair; no: Pair }> = {
  isActive: { yes: ["учётная запись включена", "account enabled"], no: ["учётная запись отключена", "account disabled"] },
  isBoarding: { yes: ["живёт в пансионе", "boarding student"], no: ["не живёт в пансионе", "not a boarding student"] },
  departed: { yes: ["уехал", "left"], no: ["не уехал", "did not leave"] },
};

const valueText = (value: unknown, language: AuditLanguage, entity: string) => {
  if (entity === "RATING" && value === "PENDING") return pick(["на модерации", "awaiting moderation"], language);
  return VALUES[String(value)] ? pick(VALUES[String(value)], language) : String(value);
};

function changesText({ details = {}, entity }: AuditLogEntry, language: AuditLanguage): string {
  const changes = { ...(details.changes as Record<string, unknown> | undefined) };
  if (typeof details.departed === "boolean") changes.departed = details.departed;
  const parts = Object.entries(changes).map(([key, value]) => {
    if (FLAGS[key]) return pick(value ? FLAGS[key].yes : FLAGS[key].no, language);
    return `${FIELDS[key] ? pick(FIELDS[key], language) : key}: ${valueText(value, language, entity)}`;
  });

  const { from, to, rows, reason, statusCode } = details;
  if (typeof rows === "number") {
    parts.push(`${language === "ru" ? "строк" : "rows"}: ${rows}`);
  } else if (typeof from === "string" && typeof to === "string") {
    parts.push(`${valueText(from, language, entity)} → ${valueText(to, language, entity)}`);
  }
  if (reason === "EXPIRED") parts.push(pick(["истёк срок", "expired"], language));
  if (typeof statusCode === "number" && statusCode >= 400) {
    parts.push(`${language === "ru" ? "код ответа" : "response code"} ${statusCode}`);
  }
  return parts.join("; ");
}

export function describeAudit(
  entry: AuditLogEntry,
  subjects: Record<string, AuditSubject>,
  language: AuditLanguage
): AuditText {
  return {
    actionText: describeAction(entry.action, language, String(entry.details?.path ?? "")),
    objectText: objectText(entry, subjects, language),
    changesText: changesText(entry, language),
  };
}
