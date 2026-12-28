/** Расширение по содержимому файла: заявленному типу и имени не верим (BE-268). */
export type AudioExtension = "mp3" | "m4a";

/** Заголовок ID3v2 — 10 байт; `ftyp` с брендом помещается в первые 12. */
const MIN_AUDIO_BYTES = 10;
/** Бренды MP4-контейнера, которые отдают обычные кодировщики аудио. */
const MP4_BRANDS = new Set(["M4A ", "M4B ", "mp41", "mp42", "isom", "iso2", "dash"]);

export function detectAudioExtension(data: Buffer): AudioExtension | null {
  if (data.length < MIN_AUDIO_BYTES) return null;
  const hasId3 = data.toString("latin1", 0, 3) === "ID3";
  // Без ID3 файл начинается сразу с кадра: синхрослово и слой III
  const hasMpegFrame = data[0] === 0xff && (data[1] & 0xe6) === 0xe2;
  if (hasId3 || hasMpegFrame) return "mp3";
  const isMp4 = data.toString("latin1", 4, 8) === "ftyp" && MP4_BRANDS.has(data.toString("latin1", 8, 12));
  return isMp4 ? "m4a" : null;
}
