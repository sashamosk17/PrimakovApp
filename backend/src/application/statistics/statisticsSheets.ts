import type { StatisticsFilter, TeachingRow } from "../../domain/repositories/IStatisticsRepository";
import type { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { formatDateKey } from "../../shared/utils/moscowTime";
import type { SchoolStatistics } from "./StatisticsUseCase";

export type StatisticsLanguage = "ru" | "en";

const TEXTS = {
  ru: {
    summary: "Сводка", weeks: "Заявки по неделям", types: "Заявки по категориям", days: "Заходы учеников", teachers: "Учителя", lessons: "Мои уроки",
    period: "Период", group: "Класс", subject: "Предмет", all: "все", noData: "нет данных",
    open: "Открытых заявок сейчас", overdue: "Из них просрочено", created: "Создано заявок за период", completed: "Выполнено за период",
    averageHours: "Среднее время выполнения, часов", students: "Учеников", activeStudents: "Заходили за период", visitors: "Заходили", since: "Заходы записываются с",
    week: "Неделя с", createdShort: "Создано", completedShort: "Выполнено", type: "Категория", count: "Количество", day: "День",
    teacher: "Учитель", activeDays: "Дней с заходом", lessonCount: "Уроков", homework: "С домашним заданием",
    typeNames: { IT: "IT", MAINTENANCE: "Ремонт", CLEANING: "Уборка", OTHER: "Другое" } as Record<string, string>,
  },
  en: {
    summary: "Summary", weeks: "Requests by week", types: "Requests by category", days: "Student visits", teachers: "Teachers", lessons: "My lessons",
    period: "Period", group: "Class", subject: "Subject", all: "all", noData: "no data",
    open: "Open requests now", overdue: "Overdue", created: "Requests created in the period", completed: "Completed in the period",
    averageHours: "Average completion time, hours", students: "Students", activeStudents: "Visited in the period", visitors: "Visited", since: "Visits recorded since",
    week: "Week of", createdShort: "Created", completedShort: "Completed", type: "Category", count: "Count", day: "Day",
    teacher: "Teacher", activeDays: "Days with a visit", lessonCount: "Lessons", homework: "With homework",
    typeNames: { IT: "IT", MAINTENANCE: "Maintenance", CLEANING: "Cleaning", OTHER: "Other" } as Record<string, string>,
  },
};
type Texts = (typeof TEXTS)["ru"];

const selection = ({ from, to, groupId, subject }: StatisticsFilter, t: Texts): string[][] => [
  [t.period, `${formatDateKey(from)} – ${formatDateKey(to)}`],
  [t.group, groupId ?? t.all],
  [t.subject, subject ?? t.all],
];

const formatHours = (hours: number, language: StatisticsLanguage) => hours.toLocaleString(language, { maximumFractionDigits: 1 });

export function schoolSheets(filter: StatisticsFilter, data: SchoolStatistics, language: StatisticsLanguage): SheetToWrite[] {
  const t = TEXTS[language];
  const { requests, students, teachers } = data;
  return [
    {
      name: t.summary,
      columnWidths: [40, 28],
      rows: [
        ...selection(filter, t),
        [t.open, String(requests.open)],
        [t.overdue, String(requests.overdue)],
        [t.created, String(requests.created)],
        [t.completed, String(requests.completed)],
        [t.averageHours, requests.averageHours === null ? t.noData : formatHours(requests.averageHours, language)],
        [t.students, String(students.total)],
        [t.activeStudents, students.collectedSince ? String(students.active) : t.noData],
        [t.since, students.collectedSince ? formatDateKey(students.collectedSince) : t.noData],
      ],
    },
    {
      name: t.weeks,
      columnWidths: [16, 12, 12],
      rows: [
        [t.week, t.createdShort, t.completedShort],
        ...requests.byWeek.map(({ weekStart, created, completed }) => [formatDateKey(weekStart), String(created), String(completed)]),
      ],
    },
    {
      name: t.types,
      columnWidths: [24, 14],
      rows: [[t.type, t.count], ...requests.byType.map(({ type, count }) => [t.typeNames[type] ?? type, String(count)])],
    },
    {
      name: t.days,
      columnWidths: [16, 14],
      rows: [[t.day, t.visitors], ...students.byDay.map(({ day, count }) => [formatDateKey(day), String(count)])],
    },
    {
      name: t.teachers,
      columnWidths: [36, 18, 12, 24],
      rows: [
        [t.teacher, t.activeDays, t.lessonCount, t.homework],
        ...teachers.map((row) => [row.teacherName, String(row.activeDays), String(row.lessons), String(row.withHomework)]),
      ],
    },
  ];
}

export function teachingSheets(filter: StatisticsFilter, rows: TeachingRow[], language: StatisticsLanguage): SheetToWrite[] {
  const t = TEXTS[language];
  return [
    {
      name: t.lessons,
      columnWidths: [16, 40, 12, 24],
      rows: [
        ...selection(filter, t),
        [],
        [t.group, t.subject, t.lessonCount, t.homework],
        ...rows.map(({ groupId, subject, lessons, withHomework }) => [groupId, subject, String(lessons), String(withHomework)]),
      ],
    },
  ];
}
