import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('список в выпадающем меню шапки получает общую полосу прокрутки', () => {
  assert.match(read('components/Header.tsx'), /max-h-72 overflow-y-auto menu-scroll/);
  assert.match(read('index.css'), /\.menu-scroll::-webkit-scrollbar \{ width: 6px; \}/);
});
