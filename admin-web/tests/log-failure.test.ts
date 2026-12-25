import assert from "node:assert/strict";
import { test } from "node:test";
import { describeFailure, logFailure } from "../src/app/logFailure.ts";

const axiosError = Object.assign(new Error("Иванова Анна уже есть"), {
  name: "AxiosError",
  code: "ERR_BAD_REQUEST",
  config: { url: "/users?email=anna@school.ru", headers: { Authorization: "Bearer secret-token" } },
  response: { status: 409, data: { user: { lastName: "Иванова" } } },
});

test("в консоль уходят тип и код ответа, но не токен, адрес и данные", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  logFailure("users", axiosError);
  assert.deepEqual(warn.mock.calls[0].arguments, ["[users] AxiosError ERR_BAD_REQUEST 409"]);
});

test("нестандартное исключение не выводится как есть", () => {
  assert.equal(describeFailure("Иванова Анна"), "unknown");
  assert.equal(describeFailure(null), "unknown");
  assert.equal(describeFailure(new TypeError("Иванова")), "TypeError");
});
