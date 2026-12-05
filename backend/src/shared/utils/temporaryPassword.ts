import { randomInt } from "crypto";

// Без похожих символов (0/O, 1/l/I), чтобы пароль можно было продиктовать или переписать с листа
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALL = UPPER + LOWER + DIGITS;

const pick = (alphabet: string): string => alphabet[randomInt(alphabet.length)];

/** Криптостойкий временный пароль, всегда проходящий политику паролей. */
export function generateTemporaryPassword(length = 12): string {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  while (chars.length < length) chars.push(pick(ALL));
  // Перемешивание Фишера — Йетса, чтобы обязательные символы не стояли в начале
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
