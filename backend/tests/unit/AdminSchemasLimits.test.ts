import { z } from 'zod';
import { updateUserSchema } from '../../src/domain/validation/adminUserSchemas';
import {
  addLessonSchema,
  canteenMenuItemSchema,
  copyWeekMenuSchema,
  createAnnouncementSchema,
  createCanteenMenuSchema,
  createScheduleSchema,
  createSubjectSchema,
  substituteTeacherSchema,
  updateAnnouncementSchema,
} from '../../src/domain/validation/adminContentSchemas';

// BE-31: у каждой строки и массива в схемах админки есть верхний предел.
// Пределы совпадают с VARCHAR в миграциях, для TEXT — разумный потолок.

const httpsUrlOfLength = (length: number): string => {
  const prefix = 'https://example.com/';
  return prefix + 'a'.repeat(length - prefix.length);
};

const emailOfLength = (length: number): string => {
  const domain = '@example.com';
  return 'a'.repeat(length - domain.length) + domain;
};

type Case = {
  name: string;
  schema: z.ZodTypeAny;
  base: Record<string, unknown>;
  field: string;
  max: number;
  make?: (length: number) => string;
};

const announcement = { title: 'T', category: 'NEWS', content: 'C' };
const lesson = {
  scheduleId: 's1',
  subject: 'Math',
  teacherId: 't1',
  startTime: '09:00',
  endTime: '09:45',
  roomNumber: '101',
};
const menuItem = { menuId: 'm1', name: 'Каша' };

const stringCases: Case[] = [
  { name: 'updateUser.email', schema: updateUserSchema, base: {}, field: 'email', max: 254, make: emailOfLength },
  { name: 'updateUser.firstName', schema: updateUserSchema, base: {}, field: 'firstName', max: 100 },
  { name: 'updateUser.lastName', schema: updateUserSchema, base: {}, field: 'lastName', max: 100 },
  { name: 'updateUser.groupName', schema: updateUserSchema, base: {}, field: 'groupName', max: 50 },

  { name: 'createAnnouncement.title', schema: createAnnouncementSchema, base: announcement, field: 'title', max: 255 },
  { name: 'createAnnouncement.category', schema: createAnnouncementSchema, base: announcement, field: 'category', max: 100 },
  { name: 'createAnnouncement.content', schema: createAnnouncementSchema, base: announcement, field: 'content', max: 20000 },
  { name: 'createAnnouncement.description', schema: createAnnouncementSchema, base: announcement, field: 'description', max: 5000 },
  { name: 'createAnnouncement.imageUrl', schema: createAnnouncementSchema, base: announcement, field: 'imageUrl', max: 2048, make: httpsUrlOfLength },
  { name: 'updateAnnouncement.content', schema: updateAnnouncementSchema, base: {}, field: 'content', max: 20000 },
  { name: 'updateAnnouncement.title', schema: updateAnnouncementSchema, base: {}, field: 'title', max: 255 },

  { name: 'createSubject.name', schema: createSubjectSchema, base: { name: 'N' }, field: 'name', max: 150 },
  { name: 'createSubject.description', schema: createSubjectSchema, base: { name: 'N' }, field: 'description', max: 2000 },

  { name: 'substitute.newTeacherId', schema: substituteTeacherSchema, base: { newTeacherId: 't' }, field: 'newTeacherId', max: 100 },
  { name: 'substitute.comment', schema: substituteTeacherSchema, base: { newTeacherId: 't' }, field: 'comment', max: 1000 },
  { name: 'substitute.scheduleId', schema: substituteTeacherSchema, base: { newTeacherId: 't' }, field: 'scheduleId', max: 100 },

  { name: 'createSchedule.groupId', schema: createScheduleSchema, base: { date: '2026-12-10' }, field: 'groupId', max: 50 },

  { name: 'addLesson.scheduleId', schema: addLessonSchema, base: lesson, field: 'scheduleId', max: 100 },
  { name: 'addLesson.subject', schema: addLessonSchema, base: lesson, field: 'subject', max: 255 },
  { name: 'addLesson.teacherId', schema: addLessonSchema, base: lesson, field: 'teacherId', max: 100 },
  { name: 'addLesson.startTime', schema: addLessonSchema, base: lesson, field: 'startTime', max: 10 },
  { name: 'addLesson.endTime', schema: addLessonSchema, base: lesson, field: 'endTime', max: 10 },
  { name: 'addLesson.roomNumber', schema: addLessonSchema, base: lesson, field: 'roomNumber', max: 50 },
  { name: 'addLesson.building', schema: addLessonSchema, base: lesson, field: 'building', max: 100 },
  { name: 'addLesson.homeworkDescription', schema: addLessonSchema, base: lesson, field: 'homeworkDescription', max: 5000 },

  { name: 'createCanteenMenu.id', schema: createCanteenMenuSchema, base: { date: '2026-12-10', mealType: 'LUNCH' }, field: 'id', max: 100 },
  { name: 'createCanteenMenu.date', schema: createCanteenMenuSchema, base: { mealType: 'LUNCH' }, field: 'date', max: 50 },

  { name: 'menuItem.menuId', schema: canteenMenuItemSchema, base: menuItem, field: 'menuId', max: 100 },
  { name: 'menuItem.name', schema: canteenMenuItemSchema, base: menuItem, field: 'name', max: 255 },
  { name: 'menuItem.description', schema: canteenMenuItemSchema, base: menuItem, field: 'description', max: 2000 },
  { name: 'menuItem.category', schema: canteenMenuItemSchema, base: menuItem, field: 'category', max: 50 },
  { name: 'menuItem.imageUrl', schema: canteenMenuItemSchema, base: menuItem, field: 'imageUrl', max: 2048, make: httpsUrlOfLength },

  { name: 'copyWeek.fromWeekStart', schema: copyWeekMenuSchema, base: { toWeekStart: '2026-12-14' }, field: 'fromWeekStart', max: 50 },
  { name: 'copyWeek.toWeekStart', schema: copyWeekMenuSchema, base: { fromWeekStart: '2026-12-07' }, field: 'toWeekStart', max: 50 },
];

describe('Admin schemas: string limits (BE-31)', () => {
  it.each(stringCases)('$name accepts exactly $max characters', ({ schema, base, field, max, make }) => {
    const value = make ? make(max) : 'a'.repeat(max);
    expect(value).toHaveLength(max);
    expect(schema.safeParse({ ...base, [field]: value }).success).toBe(true);
  });

  it.each(stringCases)('$name rejects $max + 1 characters', ({ schema, base, field, max, make }) => {
    const value = make ? make(max + 1) : 'a'.repeat(max + 1);
    expect(schema.safeParse({ ...base, [field]: value }).success).toBe(false);
  });
});

describe('Admin schemas: allergens array limits (BE-31)', () => {
  it('accepts 30 allergens of 100 characters', () => {
    const allergens = Array.from({ length: 30 }, () => 'a'.repeat(100));
    expect(canteenMenuItemSchema.safeParse({ ...menuItem, allergens }).success).toBe(true);
  });

  it('rejects 31 allergens', () => {
    const allergens = Array.from({ length: 31 }, (_, i) => `a${i}`);
    expect(canteenMenuItemSchema.safeParse({ ...menuItem, allergens }).success).toBe(false);
  });

  it('rejects an allergen longer than 100 characters', () => {
    const allergens = ['a'.repeat(101)];
    expect(canteenMenuItemSchema.safeParse({ ...menuItem, allergens }).success).toBe(false);
  });
});

describe('Admin schemas: existing rules are kept (BE-31)', () => {
  it('still rejects non-https image URLs', () => {
    const result = createAnnouncementSchema.safeParse({ ...announcement, imageUrl: 'http://example.com/a.png' });
    expect(result.success).toBe(false);
  });

  it('still requires a non-empty menu item name', () => {
    expect(canteenMenuItemSchema.safeParse({ menuId: 'm1', name: '' }).success).toBe(false);
  });

  it('still accepts a minimal valid lesson', () => {
    expect(addLessonSchema.safeParse(lesson).success).toBe(true);
  });
});

// BE-92: границы чисел равны вместимости колонок (INTEGER, DECIMAL(5,2), DECIMAL(10,2)),
// иначе Postgres отвечает ошибкой переполнения, а клиент получает 500.
const INTEGER_MAX = 2147483647;

type NumberCase = {
  name: string;
  schema: z.ZodTypeAny;
  base: Record<string, unknown>;
  field: string;
  max: number;
  above: number;
};

const integerCases: NumberCase[] = [
  { name: 'addLesson.floor', schema: addLessonSchema, base: lesson, field: 'floor' },
  { name: 'menuItem.calories', schema: canteenMenuItemSchema, base: menuItem, field: 'calories' },
  { name: 'menuItem.weight', schema: canteenMenuItemSchema, base: menuItem, field: 'weight' },
  { name: 'menuItem.displayOrder', schema: canteenMenuItemSchema, base: menuItem, field: 'displayOrder' },
].map((c) => ({ ...c, max: INTEGER_MAX, above: INTEGER_MAX + 1 }));

const decimalCases: NumberCase[] = [
  { name: 'menuItem.protein', field: 'protein', max: 999.99, above: 1000 },
  { name: 'menuItem.carbs', field: 'carbs', max: 999.99, above: 1000 },
  { name: 'menuItem.fat', field: 'fat', max: 999.99, above: 1000 },
  { name: 'menuItem.price', field: 'price', max: 99999999.99, above: 100000000 },
].map((c) => ({ ...c, schema: canteenMenuItemSchema, base: menuItem }));

describe('Admin schemas: number limits (BE-92)', () => {
  const accepts = ({ schema, base, field }: NumberCase, value: number): boolean =>
    schema.safeParse({ ...base, [field]: value }).success;

  it.each([...integerCases, ...decimalCases])('$name accepts 0 and $max', (c) => {
    expect(accepts(c, 0)).toBe(true);
    expect(accepts(c, c.max)).toBe(true);
  });

  it.each([...integerCases, ...decimalCases])('$name rejects -1 and $above', (c) => {
    expect(accepts(c, -1)).toBe(false);
    expect(accepts(c, c.above)).toBe(false);
  });

  it.each(integerCases)('$name rejects a fractional value', (c) => {
    expect(accepts(c, 1.5)).toBe(false);
  });

  it.each(decimalCases)('$name accepts a fractional value', (c) => {
    expect(accepts(c, 8.5)).toBe(true);
  });

  // 999.995 Postgres округлил бы до 1000.00 и отклонил
  it.each(decimalCases)('$name rejects a value that rounds above $max', (c) => {
    expect(accepts(c, c.max + 0.005)).toBe(false);
  });
});
