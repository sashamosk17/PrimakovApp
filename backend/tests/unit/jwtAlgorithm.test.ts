import jwt, { Algorithm } from "jsonwebtoken";
import { signToken, verifyToken } from "../../src/shared/utils/jwt";
import { AuthPayload } from "../../src/shared/types";

describe("JWT algorithm pinning", () => {
  const secret = "unit_test_jwt_secret_with_enough_length_0123456789";
  const payload: AuthPayload = {
    userId: "11111111-1111-4111-8111-111111111111",
    email: "student@example.test",
    role: "STUDENT",
    permissions: [],
  };
  const originalSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = secret;
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  it("signs tokens with HS256", () => {
    const decoded = jwt.decode(signToken(payload), { complete: true });

    expect(decoded?.header.alg).toBe("HS256");
  });

  it("accepts an HS256 token", () => {
    expect(verifyToken(signToken(payload))).toMatchObject(payload);
  });

  it.each<Algorithm>(["HS384", "HS512"])("rejects a %s token signed with the same secret", (algorithm) => {
    const token = jwt.sign(payload, secret, { algorithm, expiresIn: "7d" });

    expect(() => verifyToken(token)).toThrow("invalid algorithm");
  });

  it("rejects an unsigned token", () => {
    const token = jwt.sign(payload, null, { algorithm: "none" });

    expect(() => verifyToken(token)).toThrow(jwt.JsonWebTokenError);
  });
});
