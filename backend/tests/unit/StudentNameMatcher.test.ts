/** BE-186: дефис, тире и пробелы между номером и литерой класса не различают классы. */
import { normalizeGroup, StudentNameMatcher } from "../../src/application/grades/studentNameMatcher";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const student = (id: string, groupName: string) =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("x"), "Андрей", "Орлов", "STUDENT",
    new Date("2026-01-01T00:00:00.000Z"), undefined, true, undefined, undefined, false, undefined, groupName);

const SPELLINGS: [string, string][] = [
  ["слитно", "10А"],
  ["дефис", "10-А"],
  ["пробел и строчная буква", "10 а"],
  ["латинская A", "10-A"],
  ["дефис с пробелами", " 10 - А "],
  ["дефис U+2010", "10\u2010А"],
  ["неразрывный дефис", "10\u2011А"],
  ["короткое тире", "10\u2013А"],
  ["длинное тире", "10\u2014А"],
  ["знак минус", "10\u2212А"],
  ["неразрывный пробел", "10\u00a0А"],
  ["узкий неразрывный пробел", "10\u202fА"],
];

describe("normalizeGroup (BE-186)", () => {
  it.each(SPELLINGS)("%s — тот же класс 10А", (_name, raw) => {
    expect(normalizeGroup(raw)).toBe("10А");
  });

  it("разделитель между цифрами сохраняется: 1-1А и 11-А — разные классы", () => {
    expect(normalizeGroup("1-1А")).not.toBe(normalizeGroup("11-А"));
    expect(normalizeGroup("1 1А")).not.toBe(normalizeGroup("11А"));
  });

  it.each(["", "  ", "-", " \u2014 \u00a0-", "\u2011", null, undefined])("без класса: %p", (raw) => {
    expect(normalizeGroup(raw)).toBe("");
  });
});

describe("StudentNameMatcher — написание класса (BE-186)", () => {
  it.each(SPELLINGS)("класс в базе и в строке различаются только написанием: %s", (_name, raw) => {
    const found = { kind: "found", studentId: "std-1" };
    expect(new StudentNameMatcher([student("std-1", "10-А")]).match(raw, "Орлов Андрей")).toEqual(found);
    expect(new StudentNameMatcher([student("std-1", raw)]).match("10А", "Орлов Андрей")).toEqual(found);
  });

  it("ученик 1-1А не находится по строке 11-А", () => {
    const matcher = new StudentNameMatcher([student("std-1", "1-1А")]);
    expect(matcher.match("11-А", "Орлов Андрей")).toEqual({ kind: "not_found" });
  });

  it("ученик с классом из одних разделителей не находится", () => {
    const matcher = new StudentNameMatcher([student("std-1", "-")]);
    expect(matcher.match("-", "Орлов Андрей")).toEqual({ kind: "not_found" });
  });
});
