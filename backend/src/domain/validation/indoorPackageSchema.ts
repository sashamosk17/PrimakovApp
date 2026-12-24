import { z } from "zod";
import { EDGE_KINDS, PLACE_KINDS, SPACE_TYPES } from "../entities/IndoorMap";
import { calendarDate } from "./calendarDate";

/**
 * Файл пакета планов `primakov-indoor/1`. Лишние поля — ошибка: опечатка в `access` открыла бы
 * служебное помещение ученикам. Длины строк совпадают с колонками таблицы rooms.
 */
const COORDINATE_LIMIT = 100_000;

const coordinate = z.number().min(-COORDINATE_LIMIT).max(COORDINATE_LIMIT);
const point = z.tuple([coordinate, coordinate]);
const ring = z.array(point).min(3).max(1000);
const text = (max: number) => z.string().trim().min(1).max(max);
/** Коды попадают в URL и id: буквы, цифры, дефис, точка, подчёркивание. */
const code = (max: number) => z.string().max(max).regex(/^[\p{L}\p{N}._-]+$/u, "Допустимы буквы, цифры, «.», «_» и «-»");
const localized = (max: number) => z.strictObject({ ru: text(max), en: text(max) });

export const roomNumber = text(20);
export const roomName = text(100);
export const roomCapacity = z.number().int().min(0).max(100_000);
export const buildingCode = code(20);
export const blockCode = code(20);
export const floorLevel = z.number().int().min(-20).max(200);

const space = z.strictObject({
  key: code(64),
  type: z.enum(SPACE_TYPES),
  polygon: ring,
  holes: z.array(ring).max(50).optional(),
  number: roomNumber.optional(),
  name: localized(100).optional(),
  block: blockCode.optional(),
  keywords: z.array(text(50)).max(30).optional(),
  capacity: roomCapacity.optional(),
  doors: z.array(z.tuple([coordinate, coordinate, coordinate, coordinate])).max(100).default([]),
  access: z.enum(["all", "staff"]).default("all"),
  closed: z.boolean().default(false),
});

const floor = z.strictObject({
  level: floorLevel,
  name: localized(20),
  outline: z.array(ring).min(1).max(50),
  holes: z.array(ring).max(200).default([]),
  spaces: z.array(space).max(2000),
});

const building = z.strictObject({
  code: buildingCode,
  objectId: code(64),
  name: localized(100),
  placement: z.strictObject({
    origin: point,
    angle: z.number().min(-360).max(360).default(0),
    scale: z.number().min(0.001).max(1000).default(1),
  }).optional(),
  blocks: z.array(z.strictObject({
    code: blockCode,
    name: localized(100),
    color: z.enum(["yellow", "red", "blue", "green", "violet", "teal"]),
  })).max(50).default([]),
  floors: z.array(floor).min(1).max(60),
});

export const indoorPackageSchema = z.strictObject({
  format: z.literal("primakov-indoor/1"),
  package: z.string().max(50).regex(/^[a-z0-9][a-z0-9-]*$/i, "Допустимы латинские буквы, цифры и «-»"),
  title: text(200),
  isDemo: z.boolean(),
  source: text(500),
  approval: z.strictObject({ by: text(200), date: calendarDate, document: text(300) }).nullable().default(null),
  buildings: z.array(building).min(1).max(100),
  graph: z.strictObject({
    nodes: z.array(z.strictObject({
      id: code(100),
      at: point,
      building: buildingCode.optional(),
      level: floorLevel.optional(),
      space: code(64).optional(),
      place: z.strictObject({ kind: z.enum(PLACE_KINDS), name: localized(100), access: z.enum(["all", "staff"]).default("all") }).optional(),
    })).max(20_000),
    edges: z.array(z.strictObject({
      a: z.string().max(100),
      b: z.string().max(100),
      kind: z.enum(EDGE_KINDS),
      closed: z.boolean().default(false),
    })).max(40_000),
  }),
});

export type RawIndoorPackage = z.infer<typeof indoorPackageSchema>;
