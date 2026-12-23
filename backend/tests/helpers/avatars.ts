/** Минимальные заголовки картинок: фото профиля проверяется по сигнатуре и размерам (BE-255). */

export type AvatarType = "png" | "jpeg" | "gif" | "webp";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

/** Перед размерами — APP0, как у настоящих файлов. */
function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof0]);
}

function gif(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(13);
  bytes.write("GIF89a", 0, "latin1");
  bytes.writeUInt16LE(width, 6);
  bytes.writeUInt16LE(height, 8);
  return bytes;
}

function riff(chunk: string, payload: Buffer): Buffer {
  const head = Buffer.alloc(20);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(12 + payload.length, 4);
  head.write("WEBP", 8, "latin1");
  head.write(chunk, 12, "latin1");
  head.writeUInt32LE(payload.length, 16);
  return Buffer.concat([head, payload]);
}

export function webpLossy(width: number, height: number): Buffer {
  const payload = Buffer.alloc(10);
  Buffer.from([0x9d, 0x01, 0x2a]).copy(payload, 3);
  payload.writeUInt16LE(width, 6);
  payload.writeUInt16LE(height, 8);
  return riff("VP8 ", payload);
}

export function webpLossless(width: number, height: number): Buffer {
  const payload = Buffer.alloc(5);
  payload[0] = 0x2f;
  payload.writeUInt32LE((width - 1) | ((height - 1) << 14), 1);
  return riff("VP8L", payload);
}

export function webpExtended(width: number, height: number): Buffer {
  const payload = Buffer.alloc(10);
  payload.writeUIntLE(width - 1, 4, 3);
  payload.writeUIntLE(height - 1, 7, 3);
  return riff("VP8X", payload);
}

const BUILDERS: Record<AvatarType, (width: number, height: number) => Buffer> = { png, jpeg, gif, webp: webpLossy };

export const avatarBytes = (type: AvatarType, width = 64, height = 64): Buffer => BUILDERS[type](width, height);

export const toDataUrl = (type: string, bytes: Buffer): string => `data:image/${type};base64,${bytes.toString("base64")}`;

export const avatarUrl = (type: AvatarType, width = 64, height = 64): string => toDataUrl(type, avatarBytes(type, width, height));

/** JPEG с data URL ровно `length` символов; длина содержимого кратна 4. */
export function avatarOfLength(length: number): string {
  const url = "data:image/jpeg;base64," + avatarBytes("jpeg").toString("base64").replace(/=+$/, "");
  return url + "A".repeat(length - url.length);
}
