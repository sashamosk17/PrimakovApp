import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Mesh starts empty and requires preview rows', () => {
  const modal = readFileSync(new URL('../src/components/ImportMeshGradesModal.tsx', import.meta.url), 'utf8');
  assert.ok(modal.includes('[csvText, setCsvText] = useState<string>("")'));
  assert.match(modal, /disabled=\{loading \|\| previewRows.length === 0\}/);
});
