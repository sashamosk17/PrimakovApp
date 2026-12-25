import { parseRoomsFile } from "../../../src/domain/services/indoor/roomsFile";

const HEADER = "building,number,floor,name_ru,name_en,block,type,capacity,access,verified";
const parse = (text: string) => parseRoomsFile(text);

describe("Файл списка кабинетов", () => {
  it("CSV: BOM, кавычки, перенос строки в кавычках, CRLF, пустые строки", () => {
    const { rooms, issues } = parse(`\uFEFF${HEADER}\r\nB,101,1,"Кабинет ""Физика"", большой","A\nB",N,lab,30,staff,да\r\n\r\nB,102,-1,,,,,,,\r\n`);

    expect(issues).toEqual([]);
    expect(rooms).toEqual([
      { path: "строка 2", building: "B", number: "101", floor: 1, name: 'Кабинет "Физика", большой', nameEn: "A\nB", block: "N", type: "lab", capacity: 30, access: "staff", verified: true, isDemo: false },
      { path: "строка 5", building: "B", number: "102", floor: -1, isDemo: false },
    ]);
  });

  it("CSV: разделитель — точка с запятой, порядок колонок любой, регистр заголовков не важен", () => {
    expect(parse("Floor;Number;BUILDING\n2;201;B").rooms).toEqual([{ path: "строка 2", building: "B", number: "201", floor: 2, isDemo: false }]);
  });

  it("JSON: массив с теми же полями, необязательные могут быть null", () => {
    expect(parse('[{"building":"B","number":"101","floor":1,"capacity":null,"verified":false}]').rooms)
      .toEqual([{ path: "[0]", building: "B", number: "101", floor: 1, verified: false, isDemo: false }]);
  });

  it.each<[string, string, string]>([
    ["пустой файл", "", "header "],
    ["нет обязательной колонки", "building,number\nB,101", "header строка 1"],
    ["неизвестная колонка", "building,number,floor,acess\nB,101,1,staff", "header строка 1"],
    ["повтор колонки", "building,number,floor,floor\nB,101,1,1", "header строка 1"],
    ["нет строк", HEADER, "empty "],
    ["лишнее значение", "building,number,floor\nB,101,1,2", "columns строка 2"],
    ["незакрытая кавычка", 'building,number,floor\nB,"101,1', "quotes строка 2"],
    ["этаж не число", "building,number,floor\nB,101,1a", "schema строка 2: floor"],
    ["пустой этаж", "building,number,floor\nB,101,", "schema строка 2: floor"],
    ["неизвестный тип", "building,number,floor,type\nB,101,1,lab\nB,102,1,cave", "schema строка 3: type"],
    ["непонятный признак", "building,number,floor,verified\nB,101,1,maybe", "schema строка 2: verified"],
    ["слишком длинное название", `building,number,floor,name_ru\nB,101,1,${"я".repeat(101)}`, "schema строка 2: name_ru"],
    ["повтор кабинета", "building,number,floor\nB,101,1\nB,101,2", "duplicate_number строка 3"],
    ["битый JSON", "[{", "json "],
    ["JSON не массив", '{"rooms":[]}', "schema "],
    ["лишнее поле JSON", '[{"building":"B","number":"1","floor":1,"acess":"staff"}]', "schema [0]"],
  ])("%s", (_name, text, expected) => {
    const { issues, rooms } = parse(text);
    expect(issues.map((i) => `${i.code} ${i.path}`)).toContain(expected);
    expect(rooms).toBeUndefined();
  });

  it("одинаковые номера в разных корпусах допустимы, корпус DEMO- — демонстрационный", () => {
    expect(parse("building,number,floor\nB,101,1\nDEMO-1,101,1").rooms!.map((r) => r.isDemo)).toEqual([false, true]);
  });

  it("текст не в UTF-8 (CSV из Excel в CP1251) не принимается", () => {
    const content = Buffer.concat([Buffer.from("building,number,floor,name_ru\nB,101,1,"), Buffer.from([0xd4, 0xe8, 0xe7])]).toString("utf-8");
    const { rooms, issues } = parse(content);
    expect(rooms).toBeUndefined();
    expect(issues).toEqual([{ severity: "error", code: "encoding", path: "", message: expect.stringContaining("UTF-8") }]);
  });
});
