/** BE-255: содержимое фото профиля соответствует заявленному типу, размеры ограничены. */
import { MAX_AVATAR_SIDE, parseAvatar } from "../../src/domain/validation/avatarImage";
import { isAllowedAvatarUrl } from "../../src/domain/validation/userSchemas";
import { AvatarType, avatarBytes, avatarUrl, toDataUrl, webpExtended, webpLossless, webpLossy } from "../helpers/avatars";

const TYPES: AvatarType[] = ["png", "jpeg", "gif", "webp"];

describe("isAllowedAvatarUrl: содержимое картинки (BE-255)", () => {
  it.each(TYPES)("%s в пределах размера принимается", (type) => {
    expect(isAllowedAvatarUrl(avatarUrl(type, 1, 1))).toBe(true);
    expect(isAllowedAvatarUrl(avatarUrl(type, MAX_AVATAR_SIDE, MAX_AVATAR_SIDE))).toBe(true);
  });

  it.each(TYPES)("%s шире, выше предела или с нулевой стороной отклоняется", (type) => {
    expect(isAllowedAvatarUrl(avatarUrl(type, MAX_AVATAR_SIDE + 1, 10))).toBe(false);
    expect(isAllowedAvatarUrl(avatarUrl(type, 10, MAX_AVATAR_SIDE + 1))).toBe(false);
    expect(isAllowedAvatarUrl(avatarUrl(type, 0, 10))).toBe(false);
  });

  it.each([
    ["VP8", webpLossy],
    ["VP8L", webpLossless],
    ["VP8X", webpExtended],
  ])("webp %s: размеры читаются из своего заголовка", (_name, build) => {
    expect(isAllowedAvatarUrl(toDataUrl("webp", build(300, 200)))).toBe(true);
    expect(isAllowedAvatarUrl(toDataUrl("webp", build(MAX_AVATAR_SIDE + 1, 200)))).toBe(false);
    expect(isAllowedAvatarUrl(toDataUrl("webp", build(200, MAX_AVATAR_SIDE + 1)))).toBe(false);
  });

  it("тип в ссылке не совпадает с содержимым → отклоняется", () => {
    for (const declared of TYPES) {
      for (const actual of TYPES.filter((type) => type !== declared)) {
        expect(isAllowedAvatarUrl(toDataUrl(declared, avatarBytes(actual)))).toBe(false);
      }
    }
  });

  it.each(TYPES)("%s, обрезанный на любом байте заголовка, отклоняется без исключения", (type) => {
    const bytes = avatarBytes(type);
    const needed = { png: 24, jpeg: 29, gif: 10, webp: 30 }[type];
    for (let length = 1; length < needed; length++) {
      expect(isAllowedAvatarUrl(toDataUrl(type, bytes.subarray(0, length)))).toBe(false);
    }
  });

  it("jpeg: сегмент нулевой длины и данные до размеров не зацикливают разбор", () => {
    expect(isAllowedAvatarUrl(toDataUrl("jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff, 0xe0, 0, 0])))).toBe(false);
    expect(isAllowedAvatarUrl(toDataUrl("jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 3])))).toBe(false);
  });

  // Декодер пропускает такой маркер без длины и видит настоящие 5000×5000, а не поддельные 16×16 из комментария
  it.each([0x00, 0x01, 0xd0, 0xd7, 0xd8, 0xd9])("jpeg: маркер без длины (%i) перед размерами отклоняется", (marker) => {
    const real = avatarBytes("jpeg", 5000, 5000).subarray(2);
    const fake = avatarBytes("jpeg", 16, 16).subarray(2);
    const skipped = Buffer.alloc(2);
    skipped.writeUInt16BE(2 + real.length + 4);
    const comment = Buffer.from([0xff, 0xfe, 0, 2 + fake.length]);
    const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, marker]), skipped, real, comment, fake]);

    expect(isAllowedAvatarUrl(toDataUrl("jpeg", bytes))).toBe(false);
  });

  it("произвольные байты и HTML под видом картинки отклоняются", () => {
    expect(isAllowedAvatarUrl(toDataUrl("png", Buffer.from("<script>alert(1)</script>")))).toBe(false);
  });

  it('"" (удаление фото) разрешено', () => {
    expect(isAllowedAvatarUrl("")).toBe(true);
  });
});

describe("parseAvatar", () => {
  it("отдаёт тип и байты", () => {
    expect(parseAvatar(avatarUrl("png"))).toEqual({ type: "png", bytes: avatarBytes("png") });
  });

  it("не картинка → null", () => {
    expect(parseAvatar("https://example.com/a.png")).toBeNull();
    expect(parseAvatar("data:image/svg+xml;base64,PHN2Zy8+")).toBeNull();
  });
});
