import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describeAction, describeAudit } from "../../src/application/audit/describeAudit";
import { AuditLogEntry } from "../../src/domain/repositories/IAuditRepository";

const ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

const entry = (over: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: "1",
  userId: "u",
  action: "UPDATE_REQUEST",
  entity: "REQUEST",
  createdAt: new Date("2026-12-28T10:00:00Z"),
  ...over,
});

describe("describeAudit", () => {
  it("называет действие, заявку с описанием и изменения словами", () => {
    const text = describeAudit(
      entry({ entityId: ID, details: { changes: { status: "COMPLETED", priority: "HIGH" } } }),
      { [ID]: { kind: "REQUEST", title: "Проектор", detail: "Не включается" } },
      "ru"
    );

    expect(text).toEqual({
      actionText: "Изменение заявки",
      objectText: "Заявка «Проектор»: Не включается",
      changesText: "статус: выполнена; приоритет: высокий",
    });
  });

  it("отвечает на английском", () => {
    const text = describeAudit(
      entry({ action: "REQUEST_STATUS_CHANGED", entityId: ID, details: { from: "PENDING", to: "IN_PROGRESS" } }),
      { [ID]: { kind: "REQUEST", title: "Projector" } },
      "en"
    );

    expect(text).toEqual({
      actionText: "Request status change",
      objectText: "Request “Projector”",
      changesText: "new → in progress",
    });
  });

  it("для выезда показывает ученика", () => {
    const text = describeAudit(
      entry({ action: "BOARDING_DEPARTURE_MARKED", entity: "BOARDING", entityId: ID, details: { departed: true } }),
      { [ID]: { kind: "DEPARTURE", title: "Иванов Пётр" } },
      "ru"
    );

    expect(text.objectText).toBe("Отъезд ученика: Иванов Пётр");
    expect(text.changesText).toBe("уехал");
  });

  it("помечает отказ и неподтверждённый исход", () => {
    expect(describeAudit(entry({ action: "FAILED_DELETE_USER", entity: "USER", details: { statusCode: 403 } }), {}, "ru"))
      .toMatchObject({ actionText: "Не удалось: удаление пользователя", changesText: "код ответа 403" });
    expect(describeAudit(entry({ action: "UNCONFIRMED_CREATE_USER", entity: "USER" }), {}, "ru").actionText)
      .toBe("Исход неизвестен: создание пользователя");
  });

  it("различает действия по маршруту", () => {
    const route = (action: string, entity: string, path: string) =>
      describeAudit(entry({ action, entity, details: { method: "POST", path } }), {}, "ru").actionText;

    expect(route("CREATE_GRADE", "GRADE", "/grades/import")).toBe("Импорт оценок");
    expect(route("CREATE_CAMPUS_MAP", "CAMPUS_MAP", `/campus/versions/${ID}/publish`)).toBe("Публикация плана карты");
    expect(route("CREATE_CANTEEN", "CANTEEN", "/canteen/copy-week")).toBe("Копирование недели меню");
    expect(route("CREATE_SURVEY", "SURVEY", "/surveys/questions")).toBe("Добавление вопроса СОП в пул");
    expect(route("UPDATE_SURVEY", "SURVEY", `/surveys/questions/${ID}`)).toBe("Изменение вопроса СОП в пуле");
    expect(route("DELETE_SURVEY", "SURVEY", `/surveys/questions/${ID}`)).toBe("Удаление вопроса СОП из пула");
    expect(route("DELETE_SURVEY", "SURVEY", `/surveys/${ID}`)).toBe("Удаление опроса СОП");
  });

  it("не показывает ID: для пропавшей записи пишет, что её нет", () => {
    const text = describeAudit(entry({ action: "DELETE_STORY", entity: "STORY", entityId: ID }), {}, "ru");

    expect(text.objectText).toBe("История (запись удалена)");
  });

  it("у назначения предмета называет и предмет, и учителя", () => {
    const teacher = "11111111-1111-4111-8111-111111111111";
    const text = describeAudit(
      entry({ action: "CREATE_TEACHER_SUBJECT", entity: "SUBJECT", entityId: ID, details: { params: { teacherId: teacher } } }),
      { [ID]: { kind: "SUBJECT", title: "Физика" }, [teacher]: { kind: "USER", title: "Петрова Анна" } },
      "ru"
    );

    expect(text.objectText).toBe("Предмет «Физика», учитель Петрова Анна");
  });

  it("незнакомый код не показывает технически", () => {
    const text = describeAudit(entry({ action: "SOMETHING_NEW", entity: "SYSTEM" }), {}, "ru");

    expect(text.actionText).toBe("Другое действие");
    expect(text.objectText).toBe("Система");
  });
});

describe("describeAudit: всё, что пишет код", () => {
  it("у каждого действия, названного в исходниках, есть подпись", () => {
    const sources = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
        item.isDirectory() ? sources(join(dir, item.name)) : [readFileSync(join(dir, item.name), "utf8")]
      );
    const written = sources(join(__dirname, "../../src/application"))
      .concat(sources(join(__dirname, "../../src/presentation/controllers")))
      .flatMap((code) => [...code.matchAll(/(?:\baction: |_ACTION = )"([A-Z]+(?:_[A-Z]+)+)"/g)].map((m) => m[1]));

    expect(written).toContain("BOARDING_CURFEW_VIOLATION");
    expect(written.filter((code) => describeAction(code, "ru") === "Другое действие")).toEqual([]);
  });

  it.each([
    ["CREATE_SCHEDULE", "POST", "/schedules/lessons", "Добавление урока"],
    ["DELETE_SCHEDULE", "DELETE", "/schedules/x/lessons/y", "Удаление урока"],
    ["DELETE_CANTEEN", "DELETE", "/canteen/items/x", "Удаление блюда"],
  ])("%s называет то, что сделано", (action, method, path, label) => {
    const text = describeAudit(entry({ action, details: { method, path } }), {}, "ru");

    expect(text.actionText).toBe(label);
  });

  it("находит запись по id в другом регистре и не называет отзыв «новым»", () => {
    const text = describeAudit(
      entry({ action: "UPDATE_RATING", entity: "RATING", entityId: ID.toUpperCase(), details: { changes: { status: "PENDING" } } }),
      { [ID]: { kind: "RATING", title: "Петрова Анна" } },
      "ru"
    );

    expect(text.objectText).toBe("Отзыв об учителе: Петрова Анна");
    expect(text.changesText).toBe("статус: на модерации");
  });
});
