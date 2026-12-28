import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignableStaff, loadAssignable } from '../src/features/requests/assignees.ts';

const user = (id: string, role: string, lastName: string, isActive = true) =>
  ({ id, role, lastName, firstName: 'Имя', isActive }) as never;

test('assignees are active staff and admins, sorted by name (AW-02)', () => {
  const list = assignableStaff([
    user('1', 'STUDENT', 'А'), user('2', 'ADMIN', 'Яшин'), user('3', 'STAFF', 'Бобров'),
    user('4', 'STAFF', 'В', false), user('5', 'TEACHER', 'Г'), user('6', 'SUPERADMIN', 'Д'),
  ]);
  assert.deepEqual(list, [
    { id: '3', name: 'Бобров Имя' }, { id: '6', name: 'Д Имя' }, { id: '2', name: 'Яшин Имя' },
  ]);
});

test('request card shows author and assignee from the server, without invented staff (BE-272)', () => {
  const view = readFileSync('src/pages/RequestsView.tsx', 'utf8');
  assert.match(view, /req\.creatorName/);
  assert.match(view, /req\.assigneeName/);
  assert.doesNotMatch(view, /staff-it-1|Васильев/);
});

test('staff are loaded by role, every page (more than 500 accounts)', async () => {
  const asked: string[] = [];
  const list = await loadAssignable(async (role, page) => {
    asked.push(role + page);
    return { users: [user(role + page, role, role + page)], totalPages: role === 'STAFF' ? 2 : 1 };
  });
  assert.deepEqual(asked.sort(), ['ADMIN1', 'STAFF1', 'STAFF2', 'SUPERADMIN1']);
  assert.equal(list.length, 4);
});

test('clearing the assignee sends null', () => {
  assert.match(readFileSync('src/pages/RequestsView.tsx', 'utf8'), /assigneeInput \|\| null/);
});
