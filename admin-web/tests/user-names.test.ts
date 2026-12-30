import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formalName } from '../src/features/users/names.ts';

test('formal name is last, first and middle, without gaps when there is no middle name (BE-304)', () => {
  assert.equal(formalName({ lastName: 'Соколова', firstName: 'Елена', middleName: 'Андреевна' }), 'Соколова Елена Андреевна');
  assert.equal(formalName({ lastName: 'Кларк', firstName: 'Элизабет', middleName: null }), 'Кларк Элизабет');
  assert.equal(formalName({ lastName: 'Кларк', firstName: 'Элизабет' }), 'Кларк Элизабет');
});

test('both user forms and the CSV import send the middle name', () => {
  for (const file of ['AddUserModal', 'EditUserModal', 'ImportCsvModal']) {
    assert.match(readFileSync(`src/components/${file}.tsx`, 'utf8'), /middleName/, file);
  }
});
