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
