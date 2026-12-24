import { spawnSync } from 'node:child_process';
import { mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const mode = process.argv[2];
if (!['fast', 'full'].includes(mode)) throw Error('Usage: node scripts/check.mjs fast|full');
mkdirSync('.local-check', { recursive: true });
const log = '.local-check/' + mode + '-' + Date.now() + '.log';
console.log(log);

function step(cwd, command, report = true) {
  // Only constant commands enter the shell. Git paths stay in memory.
  const result = spawnSync(command, { cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 });
  const output = [result.stdout, result.stderr, result.error].filter(Boolean).join('\n');
  appendFileSync(log, '\n' + cwd + '> ' + command + '\n' + output);
  const tests = command.startsWith('flutter test') || command === 'npm test';
  const incomplete = tests && (command === 'npm test'
    ? !/# pass [1-9]/.test(output) || /# (skipped|todo) [1-9]/.test(output)
    : !/All tests passed!/.test(output) || /\+\d+ ~\d+/.test(output));
  if (result.status !== 0 || incomplete) {
    const reason = output.split(/[\r\n]/).find(line => /error|not ok|failed|exception/i.test(line));
    console.error('FAIL', cwd, command, '-', reason?.trim().slice(0, 155) ||
      (result.status === 0 ? 'missing or skipped tests' : result.error?.message || 'exit ' + result.status));
    process.exitCode = 1;
    if (!report) process.exit(1);
  } else if (report) console.log('PASS', cwd, command, '- exit 0');
  return result.stdout;
}

const paths = mode === 'fast' ? [
  'git diff --no-renames --name-only -z',
  'git diff --cached --no-renames --name-only -z',
  'git ls-files --others --exclude-standard -z',
].flatMap(cmd => step('.', cmd, false).split('\0')).filter(Boolean) : [];
const all = !paths.length || paths.some(p => !/^(flutter|admin-web)\//.test(p));
step('.', 'node scripts/perf/check.mjs');
const changed = dir => all || paths.some(p => p.startsWith(dir + '/'));
if (changed('admin-web')) {
  if (mode === 'full' || !existsSync('admin-web/node_modules') ||
      paths.some(p => /^admin-web\/package.*json$/.test(p))) step('admin-web', 'npm ci');
  step('admin-web', 'npm run lint');
  step('admin-web', 'npm test');
  if (mode === 'full') step('admin-web', 'npm run build');
}
if (changed('flutter')) {
  step('flutter', 'flutter pub get');
  step('flutter', 'flutter analyze --no-fatal-infos --no-pub');
  step('flutter', 'flutter test --no-pub --dart-define=API_BASE_URL=http://127.0.0.1:13000/api');
}
