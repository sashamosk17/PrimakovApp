import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesStatus } from "../src/features/requests/filter.ts";

test("по умолчанию только невыполненные: новые и в работе", () => {
  const all = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
  assert.deepEqual(all.filter((s) => matchesStatus(s, "OPEN")), ["PENDING", "IN_PROGRESS"]);
  assert.deepEqual(all.filter((s) => matchesStatus(s, "ALL")), all);
  assert.deepEqual(all.filter((s) => matchesStatus(s, "CANCELLED")), ["CANCELLED"]);
});
