import { maskPath } from "../../src/shared/maskPath";

describe("maskPath", () => {
  it("оставляет разделы API и скрывает id, даты, почту и имена", () => {
    expect(maskPath("/api/schedule/user/3f2a9c1e-0000-4000-8000-1234567890ab/2026-12-25")).toBe(
      "/api/schedule/user/:id/:id"
    );
    expect(maskPath("/api/users/anna@school.ru/QR_Token")).toBe("/api/users/:id/:id");
    expect(maskPath("/api/people/%D0%98%D0%B2%D0%B0%D0%BD")).toBe("/api/people/:id");
  });

  it("не меняет пути без значений", () => {
    expect(maskPath("/api/canteen/menu/today")).toBe("/api/canteen/menu/today");
    expect(maskPath("/")).toBe("/");
  });
});
