/*
 * Пересборка zip перед разбором: берутся только записи центрального каталога, распаковка идёт
 * с пределом на настоящие байты. Читателю достаётся архив без сжатия — объявленные в исходном
 * файле размеры и скрытые от каталога записи на него не влияют.
 */
import { inflateRawSync } from "zlib";

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const END_LENGTH = 22;
const CENTRAL_LENGTH = 46;
const LOCAL_LENGTH = 30;
const MAX_ENTRIES = 200;
const STORED = 0;
const DEFLATED = 8;

interface Entry {
  name: Buffer;
  data: Buffer;
  crc: number;
}

const invalid = (): Error => new Error("Not a supported zip archive");

function findEnd(file: Buffer): number {
  // Конец каталога — в хвосте: 22 байта и комментарий до 64 КБ
  const from = Math.max(0, file.length - END_LENGTH - 0xffff);
  for (let at = file.length - END_LENGTH; at >= from; at -= 1) {
    if (file.readUInt32LE(at) === END) return at;
  }
  throw invalid();
}

function unpack(file: Buffer, at: number, remaining: number): Buffer {
  const method = file.readUInt16LE(at + 10);
  const size = file.readUInt32LE(at + 20);
  const local = file.readUInt32LE(at + 42);
  if (file.readUInt32LE(local) !== LOCAL) throw invalid();
  const start = local + LOCAL_LENGTH + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
  if (start + size > file.length) throw invalid();
  const packed = file.subarray(start, start + size);
  if (method === STORED && size <= remaining) return packed;
  if (method !== DEFLATED) throw invalid();
  return inflateRawSync(packed, { maxOutputLength: Math.max(remaining, 1) });
}

function readEntries(file: Buffer, maxBytes: number): Entry[] {
  const end = findEnd(file);
  const count = file.readUInt16LE(end + 10);
  if (count === 0 || count > MAX_ENTRIES) throw invalid();

  const entries: Entry[] = [];
  let at = file.readUInt32LE(end + 16);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (file.readUInt32LE(at) !== CENTRAL) throw invalid();
    const nameLength = file.readUInt16LE(at + 28);
    const data = unpack(file, at, maxBytes - total);
    total += data.length;
    if (total > maxBytes) throw invalid();
    entries.push({
      name: file.subarray(at + CENTRAL_LENGTH, at + CENTRAL_LENGTH + nameLength),
      data,
      crc: file.readUInt32LE(at + 16),
    });
    at += CENTRAL_LENGTH + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return entries;
}

/** Бросает на всём, что не обычный zip, и когда содержимое больше `maxBytes`. */
export function repackZip(file: Buffer, maxBytes: number): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const entries = readEntries(file, maxBytes);
  for (const { name, data, crc } of entries) {
    const local = Buffer.alloc(LOCAL_LENGTH);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const header = Buffer.alloc(CENTRAL_LENGTH);
    header.writeUInt32LE(CENTRAL, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(header, name);
    offset += LOCAL_LENGTH + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(END_LENGTH);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
