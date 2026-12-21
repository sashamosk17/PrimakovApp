/** UUID вместо коротких id из моков: маршруты с id в пути проверяют формат (BE-145). */
const UUIDS: Record<string, string> = {
  "user-1": "11111111-0000-4000-8000-000000000001",
  "user-2": "11111111-0000-4000-8000-000000000002",
  "teacher-1": "22222222-0000-4000-8000-000000000001",
  "req-1": "33333333-0000-4000-8000-000000000001",
  "req-2": "33333333-0000-4000-8000-000000000002",
};

export const USER_1 = UUIDS["user-1"];
export const USER_2 = UUIDS["user-2"];
export const TEACHER_1 = UUIDS["teacher-1"];
export const REQ_1 = UUIDS["req-1"];
export const REQ_2 = UUIDS["req-2"];

/** Меняет короткие id записей мока (`field` — имя его внутреннего массива) на UUID выше. */
export function withUuidIds<T extends object>(repository: T, field: "users" | "requests"): T {
  const items = (repository as unknown as Record<string, Array<{ id: string }>>)[field];
  for (const item of items) item.id = UUIDS[item.id] ?? item.id;
  return repository;
}
