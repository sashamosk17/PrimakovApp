import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = (file:string) => readFileSync('src/'+file,'utf8');

test('offline shell uses local icons throughout', () => {
  const sources = readdirSync('src',{recursive:true,encoding:'utf8'}).filter(f => f.endsWith('.tsx'));
  assert.deepEqual(sources.filter(f => read(f).includes('material-symbols-outlined')),[]);
});
test('login scrolls, uses labelled fields and has no environment picker', () => {
  const login = read('components/LoginModal.tsx');
  assert.match(login,/overflow-y-auto/);
  assert.equal(login.match(/<Field /g)?.length,2);
  assert.doesNotMatch(login,/serverUrl|setApiBaseUrl/);
});
test('dialogs use native modality and protect credentials on dismiss', () => {
  assert.match(read('components/ui/Dialog.tsx'),/showModal\(/);
  assert.match(read('components/TemporaryPasswordModal.tsx'),/confirm\(/);
});
test('hash is restricted to registered sections and role', async () => {
  const {resolveSection} = await import('../src/app/sections.ts');
  assert.equal(resolveSection('#users',false),'users');
  assert.equal(resolveSection('#users',true),'requests');
  assert.equal(resolveSection('#unknown',false),'dashboard');
});
test('teacher ratings section is marked with a plain star, not a rosette', async () => {
  const {sections} = await import('../src/app/sections.ts');
  assert.equal(sections.find(section => section.id === 'ratings')?.icon, 'star');
});
