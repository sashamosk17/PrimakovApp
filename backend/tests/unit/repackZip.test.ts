/** BE-279: предел распаковки считается по настоящим байтам, а не по объявленным в архиве. */
import { deflateRawSync } from "zlib";
import { repackZip } from "../../src/infrastructure/spreadsheet/repackZip";

const LIMIT = 1000;

interface Entry {
  name: string;
  data: Buffer;
  /** Что архив говорит о размере; по умолчанию правда. */
  declared?: number;
}

function zip(entries: Entry[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, declared = data.length } of entries) {
    const packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(declared, 22);
    local.writeUInt16LE(name.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(8, 10);
    header.writeUInt32LE(packed.length, 20);
    header.writeUInt32LE(declared, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), packed);
    central.push(header, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe("repackZip", () => {
  it("keeps the content of every listed entry", () => {
    const packed = repackZip(zip([{ name: "a.xml", data: Buffer.from("<a/>") }]), LIMIT);

    expect(packed.includes("a.xml")).toBe(true);
    expect(packed.includes("<a/>")).toBe(true);
  });

  it("stops at the limit even when the archive understates the size", () => {
    const bomb = zip([{ name: "a.xml", data: Buffer.alloc(100_000), declared: 1 }]);

    expect(() => repackZip(bomb, LIMIT)).toThrow();
  });

  it("counts all entries together", () => {
    const half = Buffer.alloc(600);

    expect(() => repackZip(zip([{ name: "a", data: half }, { name: "b", data: half }]), LIMIT)).toThrow();
  });

  it("drops an entry that the central directory does not list", () => {
    const hidden = zip([{ name: "hidden.xml", data: Buffer.alloc(100_000) }]);
    const listed = zip([{ name: "a.xml", data: Buffer.from("<a/>") }]);
    const end = listed.length - 22;
    // Скрытая запись впереди: смещения каталога сдвигаются на её длину
    const file = Buffer.concat([hidden, listed]);
    const directory = listed.readUInt32LE(end + 16);
    file.writeUInt32LE(directory + hidden.length, hidden.length + end + 16);
    file.writeUInt32LE(hidden.length, hidden.length + directory + 42);

    expect(repackZip(file, LIMIT).includes("hidden.xml")).toBe(false);
  });

  it.each([Buffer.alloc(0), Buffer.from("not a zip at all, just some text")])("rejects what is not a zip", (file) => {
    expect(() => repackZip(file, LIMIT)).toThrow();
  });
});
