import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { evaluateNativeVersionChange } from './ci/native-version-check.mjs';

const root = process.cwd();
const headSha = process.env.HEAD_SHA?.trim() || '';
const headRef = headSha || 'WORKTREE';
const eventName = process.env.GITHUB_EVENT_NAME ?? '';

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  }).trim();
}

function resolveBaseSha() {
  let baseSha = process.env.BASE_SHA?.trim() || '';
  if (eventName === 'pull_request') {
    if (!baseSha || /^0+$/.test(baseSha)) {
      throw new Error('BASE_SHA must contain the pull request base branch SHA.');
    }
    return git(['merge-base', baseSha, headSha || 'HEAD']);
  }

  if (!baseSha || /^0+$/.test(baseSha)) baseSha = 'HEAD^';
  return baseSha;
}

function readJsonAtRef(ref, filePath) {
  return JSON.parse(git(['show', `${ref}:${filePath}`]));
}

function readWorkingJson(filePath) {
  return JSON.parse(fs.readFileSync(path.join(root, filePath), 'utf8'));
}

function changedFiles(baseSha) {
  if (headRef !== 'WORKTREE') {
    return git(['diff', '--name-only', '--no-renames', '-z', baseSha, headRef]).split('\0').filter(Boolean);
  }

  const tracked = git(['diff', '--name-only', '--no-renames', '-z', baseSha]).split('\0').filter(Boolean);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
  return [...new Set([...tracked, ...untracked])];
}

function withArchivedProject(ref, action) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'native-config-check-'));
  try {
    const archive = execFileSync('git', ['archive', '--format=tar', ref], {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
    });
    execFileSync('tar', ['-xf', '-', '-C', directory], {
      cwd: root,
      input: archive,
      maxBuffer: 32 * 1024 * 1024,
    });

    const nodeModules = path.join(root, 'node_modules');
    if (!fs.existsSync(nodeModules)) {
      throw new Error('Install dependencies with npm ci before resolving Expo config.');
    }
    fs.symlinkSync(
      nodeModules,
      path.join(directory, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    return action(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function resolveExpoConfig(directory) {
  const expoCli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
  const output = execFileSync(process.execPath, [expoCli, 'config', '--json'], {
    cwd: directory,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 32 * 1024 * 1024,
  });
  return JSON.parse(output);
}

function expoConfigAtRef(ref) {
  return withArchivedProject(ref, resolveExpoConfig);
}

const baseSha = resolveBaseSha();
const basePackage = readJsonAtRef(baseSha, 'package.json');
const headPackage = headRef === 'WORKTREE'
  ? readWorkingJson('package.json')
  : readJsonAtRef(headRef, 'package.json');
const baseAppJson = readJsonAtRef(baseSha, 'app.json');
const headAppJson = headRef === 'WORKTREE'
  ? readWorkingJson('app.json')
  : readJsonAtRef(headRef, 'app.json');
const changes = changedFiles(baseSha);
const expoConfigFilesChanged = changes.some((filePath) => (
  filePath === 'app.json' || /^app\.config\.(?:js|cjs|mjs|ts)$/.test(filePath)
));

let baseExpoConfig = baseAppJson.expo;
let headExpoConfig = headAppJson.expo;
if (expoConfigFilesChanged) {
  baseExpoConfig = expoConfigAtRef(baseSha);
  headExpoConfig = headRef === 'WORKTREE'
    ? resolveExpoConfig(root)
    : expoConfigAtRef(headRef);
}

const result = evaluateNativeVersionChange({
  basePackage,
  headPackage,
  baseExpoConfig,
  headExpoConfig,
  changedPaths: changes,
});

console.log(`Native version check: base=${baseSha}; head=${headRef}`);
if (result.nativeChanges.length === 0) {
  console.log('No native configuration or dependency changes detected.');
} else {
  console.log('Native fields changed:');
  for (const change of result.nativeChanges) console.log(`- ${change}`);
}

if (result.nativeChanges.length && !result.versionBumped) {
  console.error(
    `These native changes require expo.version to change (current: ${result.currentVersion || '<missing>'}).`,
  );
  console.error('Fix: update expo.version in app.json to a new version, then commit that change.');
  process.exitCode = 1;
} else if (result.nativeChanges.length) {
  console.log(
    `Native changes detected; app version changed from ${result.previousVersion} to ${result.currentVersion}.`,
  );
}
