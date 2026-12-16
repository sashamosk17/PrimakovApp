import { errorMessage } from "../../src/shared/errorMessage";

describe("errorMessage", () => {
  it("returns the message of an Error", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
  });

  it("returns the message of an error-like object", () => {
    expect(errorMessage({ message: "driver failure" })).toBe("driver failure");
  });

  it.each([undefined, null, "text", 42, {}, { message: 7 }])(
    "returns undefined for %p, so callers keep their fallback text",
    (thrown) => {
      expect(errorMessage(thrown)).toBeUndefined();
    }
  );
});
