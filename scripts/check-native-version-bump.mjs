import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const base = process.env.BASE_SHA || 'HEAD^';
let previous;
try {
  previous = JSON.parse(execFileSync('git', ['show', `${base}:app.json`], { encoding: 'utf8' }));
} catch {
  console.log('Native version check skipped: no previous app.json is available.');
  process.exit(0);
}

const current = JSON.parse(readFileSync('app.json', 'utf8'));
const previousVersion = previous.expo?.version;
const currentVersion = current.expo?.version;
if (!previousVersion || !currentVersion) throw new Error('Both app.json versions must be set.');

const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' })
  .split(/\r?\n/)
  .filter(Boolean);
const nativePaths = /^(?:app\.json|app\.config\.[^/]+|package(?:-lock)?\.json|android\/|ios\/|plugins\/)/;
const nativeChanges = changed.filter((path) => nativePaths.test(path));

if (nativeChanges.length && previousVersion === currentVersion) {
  console.error(`Native configuration or dependency changes require an app.json version bump (${currentVersion}).`);
  for (const path of nativeChanges) console.error(`- ${path}`);
  process.exit(1);
}
console.log(nativeChanges.length
  ? `Native changes detected; app version changed from ${previousVersion} to ${currentVersion}.`
  : 'No native configuration or dependency changes detected.');
