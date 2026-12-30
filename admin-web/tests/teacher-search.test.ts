import test from "node:test";
import assert from "node:assert/strict";
import { matchesName } from "../src/features/survey/teacherSearch.ts";

test("BE-305 a teacher is found by the first letters of any part of the name", () => {
  for (const query of ["", "Со", "ан", "со ан", "анна сок", "  СОКОЛОВА "]) assert.ok(matchesName("Соколова Анна", query), query);
  for (const query of ["кол", "нна", "сок иг"]) assert.ok(!matchesName("Соколова Анна", query), query);
  assert.ok(matchesName("Королёв Пётр", "короле пет"));
  assert.ok(matchesName("Римская-Корсакова Ева", "кор"));
});
