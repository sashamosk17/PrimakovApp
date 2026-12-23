/** Фото профиля: data URL → тип и байты, размеры — из заголовка файла (BE-255). */

export type AvatarType = "png" | "jpeg" | "webp" | "gif";

export interface AvatarImage {
  type: AvatarType;
  bytes: Buffer;
}

interface ImageSize {
  width: number;
  height: number;
}

/** Файл в 150 КБ может распаковаться в гигабайты: клиент чужого фото не должен из-за этого упасть. */
export const MAX_AVATAR_SIDE = 4096;

/** Растровые форматы; SVG запрещён — в нём бывают скрипты и внешние ссылки. */
const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

export function parseAvatar(dataUrl: string): AvatarImage | null {
  const match = DATA_IMAGE.exec(dataUrl);
  if (!match || match[2].length % 4 !== 0) return null;
  return { type: match[1] as AvatarType, bytes: Buffer.from(match[2], "base64") };
}

/** Содержимое соответствует типу, стороны — от 1 до MAX_AVATAR_SIDE. */
export function isSafeAvatar({ type, bytes }: AvatarImage): boolean {
  const size = SIZE_READERS[type](bytes);
  return size !== null && isAllowedSide(size.width) && isAllowedSide(size.height);
}

const isAllowedSide = (side: number): boolean => side >= 1 && side <= MAX_AVATAR_SIDE;

/** null — сигнатура другая или заголовок неполный. */
const SIZE_READERS: Record<AvatarType, (bytes: Buffer) => ImageSize | null> = {
  png: readPngSize,
  jpeg: readJpegSize,
  gif: readGifSize,
  webp: readWebpSize,
};

const ascii = (bytes: Buffer, start: number, end: number): string => bytes.toString("latin1", start, end);

function readPngSize(bytes: Buffer): ImageSize | null {
  if (bytes.length < 24 || ascii(bytes, 0, 8) !== "\x89PNG\r\n\x1a\n" || ascii(bytes, 12, 16) !== "IHDR") return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function readGifSize(bytes: Buffer): ImageSize | null {
  if (bytes.length < 10 || !["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) return null;
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
}

/** Сегменты с длиной, допустимые до размеров: DHT, DAC, DQT, DRI, APP0…APP15 и комментарий. */
const isJpegHeaderSegment = (marker: number): boolean =>
  [0xc4, 0xcc, 0xdb, 0xdd, 0xfe].includes(marker) || (marker >= 0xe0 && marker <= 0xef);

/** Размеры — в сегменте SOF0…SOF15; C4, C8 и CC из этого ряда — не SOF. Перед ним идут сегменты с длиной. */
function readJpegSize(bytes: Buffer): ImageSize | null {
  if (bytes.length < 2 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1; // байт-заполнитель перед маркером
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    // У остальных маркеров нет длины или им здесь не место: декодер пошёл бы дальше иначе, чем мы
    if (!isJpegHeaderSegment(marker)) return null;
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function readWebpSize(bytes: Buffer): ImageSize | null {
  if (bytes.length < 25 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 12) !== "WEBP") return null;
  const chunk = ascii(bytes, 12, 16);
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (bytes.length < 30) return null;
  if (chunk === "VP8 " && bytes.readUIntBE(23, 3) === 0x9d012a) {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8X") return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  return null;
}
