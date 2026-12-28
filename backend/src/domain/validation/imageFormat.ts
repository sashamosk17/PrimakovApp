/** Расширение картинки по содержимому: заявленному типу не верим. SVG не принимается — в нём бывает код (BE-290). */
export type ImageExtension = "jpg" | "png" | "webp";

export function detectImageExtension(data: Buffer): ImageExtension | null {
  const starts = (signature: string, offset = 0) =>
    data.toString("latin1", offset, offset + signature.length) === signature;
  if (starts("\xff\xd8\xff")) return "jpg";
  if (starts("\x89PNG\r\n\x1a\n")) return "png";
  return starts("RIFF") && starts("WEBP", 8) ? "webp" : null;
}
