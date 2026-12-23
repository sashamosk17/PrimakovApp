import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Check every write handler alongside the two end-to-end browser scenarios.
const source = ['App.tsx','features/announcements/useAnnouncements.ts']
  .map(file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')).join('\n');
const handlers = [...source.matchAll(/const (handle\w+) = async [\s\S]*?^  };/gm)];
assert.equal(handlers.length, 28);
for (const [body, name] of handlers) {
  if (name === 'handleLogin') continue;
  test('W2 ' + name + ' isolates demo from dashboard failures', () => {
    assert.doesNotMatch(body, /serverUnavailableWarning|dashboardWarning/);
    assert.match(body, /if \(isDemoMode\)/);
  });
}
