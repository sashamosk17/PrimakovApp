import assert from "node:assert/strict";
import { test } from "node:test";
import { canSignIn, isRequestsOnly, requestUpdateCall, requestsListPath } from "../src/access.ts";

const change = { status: "COMPLETED", notes: "Заменили лампу", assigneeId: "assignee-id" };

test("в панель входят только ADMIN, SUPERADMIN и STAFF", () => {
  assert.deepEqual(["ADMIN", "SUPERADMIN", "STAFF"].map(canSignIn), [true, true, true]);
  assert.deepEqual(["STUDENT", "TEACHER", "", undefined].map(canSignIn), [false, false, false, false]);
});

test("только STAFF ограничен очередью заявок", () => {
  assert.equal(isRequestsOnly("STAFF"), true);
  assert.equal(isRequestsOnly("ADMIN"), false);
  assert.equal(isRequestsOnly("SUPERADMIN"), false);
});

test("STAFF читает очередь вне /admin, администратор — админский список", () => {
  assert.equal(requestsListPath("STAFF"), "/requests/active");
  assert.equal(requestsListPath("ADMIN"), "/admin/requests");
  assert.equal(requestsListPath("SUPERADMIN"), "/admin/requests");
});

test("STAFF меняет только статус и заметку через /requests/:id/status", () => {
  assert.deepEqual(requestUpdateCall("STAFF", "req-1", change), {
    url: "/requests/req-1/status",
    body: { status: "COMPLETED", notes: "Заменили лампу" },
  });
});

test("администратор назначает исполнителя через /admin/requests/:id", () => {
  assert.deepEqual(requestUpdateCall("ADMIN", "req-1", change), {
    url: "/admin/requests/req-1",
    body: change,
  });
});
