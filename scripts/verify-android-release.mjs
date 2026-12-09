import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const apkPath = process.argv[2] ?? '';
const expectedVersion = process.env.APP_VERSION ?? '';
const expectedVersionCode = process.env.EXPECTED_VERSION_CODE ?? '';
const androidHome = process.env.ANDROID_HOME ?? '';
const javaHome = process.env.JAVA_HOME ?? '';
const checks = [];
let failed = false;

function record(label, passed, details) {
  const status = passed ? 'PASS' : 'FAIL';
  const line = `${status}: ${label} | ${details}`;
  console.log(line);
  checks.push(`- **${label}: ${status}** — ${details}`);
  if (!passed) failed = true;
}

function runTool(toolPath, args, env = process.env) {
  if (!toolPath) return { status: null, stdout: '', stderr: '', error: 'tool path unavailable' };
  const result = spawnSync(toolPath, args, {
    encoding: 'utf8',
    env,
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error?.code ?? '',
  };
}

function exitDescription(result) {
  return result.status === null
    ? `could not run (${result.error || 'unknown error'})`
    : `exit=${result.status}`;
}

function normalizeFingerprint(value) {
  return value.replace(/[:\s]/g, '').toLowerCase();
}

const buildToolsRoot = androidHome ? path.join(androidHome, 'build-tools') : '';
let buildToolsVersion = '';
if (buildToolsRoot && fs.existsSync(buildToolsRoot)) {
  buildToolsVersion = fs.readdirSync(buildToolsRoot)
    .filter((entry) => fs.statSync(path.join(buildToolsRoot, entry)).isDirectory())
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
    .at(-1) ?? '';
}
const buildToolsDir = buildToolsVersion ? path.join(buildToolsRoot, buildToolsVersion) : '';
const aapt2 = buildToolsDir ? path.join(buildToolsDir, 'aapt2') : '';
const aapt = buildToolsDir ? path.join(buildToolsDir, 'aapt') : '';
const apksigner = buildToolsDir ? path.join(buildToolsDir, 'apksigner') : '';
const keytool = javaHome ? path.join(javaHome, 'bin', 'keytool') : '';

record(
  'Android build-tools selection',
  Boolean(buildToolsVersion && [aapt2, aapt, apksigner].every((tool) => fs.existsSync(tool))),
  `version=${buildToolsVersion || '<unavailable>'}`,
);
record('APK file', Boolean(apkPath && fs.existsSync(apkPath) && fs.statSync(apkPath).size > 0), `path=${apkPath || '<unavailable>'}`);

const signatureResult = runTool(apksigner, ['verify', apkPath]);
record('APK signature verification', signatureResult.status === 0, exitDescription(signatureResult));

const keystoreOutput = runTool(keytool, [
  '-list',
  '-v',
  '-keystore',
  process.env.ANDROID_KEYSTORE_PATH ?? '',
  '-alias',
  process.env.ANDROID_KEY_ALIAS ?? '',
  '-storepass:env',
  'ANDROID_KEYSTORE_PASSWORD',
]);
const keystoreFingerprint = keystoreOutput.stdout.match(/^\s*SHA256:\s*([0-9a-fA-F: ]+)\s*$/mi)?.[1] ?? '';
record(
  'Release keystore certificate fingerprint extraction',
  keystoreOutput.status === 0 && Boolean(keystoreFingerprint),
  `${exitDescription(keystoreOutput)}; SHA-256=${normalizeFingerprint(keystoreFingerprint) || '<unavailable>'}`,
);

const apkSignerOutput = runTool(apksigner, ['verify', '--print-certs', apkPath]);
const apkFingerprint = apkSignerOutput.stdout.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F: ]+)/i)?.[1] ?? '';
record(
  'APK signer certificate fingerprint extraction',
  apkSignerOutput.status === 0 && Boolean(apkFingerprint),
  `${exitDescription(apkSignerOutput)}; SHA-256=${normalizeFingerprint(apkFingerprint) || '<unavailable>'}`,
);
const normalizedKeystoreFingerprint = normalizeFingerprint(keystoreFingerprint);
const normalizedApkFingerprint = normalizeFingerprint(apkFingerprint);
record(
  'Release certificate fingerprint match',
  Boolean(normalizedKeystoreFingerprint && normalizedApkFingerprint)
    && normalizedKeystoreFingerprint === normalizedApkFingerprint,
  `keystore=${normalizedKeystoreFingerprint || '<unavailable>'}; apk=${normalizedApkFingerprint || '<unavailable>'}`,
);

const badgingResult = runTool(aapt2, ['dump', 'badging', apkPath]);
const badging = badgingResult.stdout;
const actualPackage = badging.match(/^package:.*\bname='([^']*)'/m)?.[1] ?? '';
const actualVersionCode = badging.match(/^package:.*\bversionCode='([^']*)'/m)?.[1] ?? '';
const actualVersionName = badging.match(/^package:.*\bversionName='([^']*)'/m)?.[1] ?? '';
record('APK metadata extraction', badgingResult.status === 0, `${exitDescription(badgingResult)}; tool=${aapt2 || '<unavailable>'}`);
record('APK package name', actualPackage === 'com.moncombi.app', `actual=${actualPackage || '<unavailable>'}; expected=com.moncombi.app`);
record('APK versionCode', actualVersionCode === expectedVersionCode, `actual=${actualVersionCode || '<unavailable>'}; expected=${expectedVersionCode || '<unavailable>'}`);
record('APK versionName', actualVersionName === expectedVersion, `actual=${actualVersionName || '<unavailable>'}; expected=${expectedVersion || '<unavailable>'}`);

let embeddedRuntimeVersion = '';
let runtimeReadError = '';
const manifestResult = runTool(aapt, ['dump', 'xmltree', apkPath, 'AndroidManifest.xml']);
if (manifestResult.status !== 0) {
  runtimeReadError = `aapt ${exitDescription(manifestResult)}`;
} else {
  const rows = manifestResult.stdout.split(/\r?\n/);
  const nameIndex = rows.findIndex((line) => line.includes('expo.modules.updates.EXPO_RUNTIME_VERSION'));
  const valueRow = nameIndex < 0
    ? undefined
    : rows.slice(nameIndex + 1, nameIndex + 4).find((line) => line.includes('android:value'));
  const manifestValue = valueRow?.match(/android:value[^=]*=(?:"([^"]+)"|(\S+))/);
  embeddedRuntimeVersion = manifestValue?.[1] ?? manifestValue?.[2] ?? '';
  if (embeddedRuntimeVersion.startsWith('@') || embeddedRuntimeVersion.startsWith('0x')) {
    const resourcesResult = runTool(aapt, ['dump', 'resources', apkPath]);
    if (resourcesResult.status !== 0) {
      runtimeReadError = `aapt resources ${exitDescription(resourcesResult)}`;
      embeddedRuntimeVersion = '';
    } else {
      const resourceRows = resourcesResult.stdout.split(/\r?\n/);
      const resourceIndex = resourceRows.findIndex((line) => line.includes(':string/expo_runtime_version:'));
      if (resourceIndex >= 0) {
        const followingRows = resourceRows.slice(resourceIndex + 1);
        const nextResource = followingRows.findIndex((line) => /^\s*resource\s/.test(line));
        const section = nextResource < 0 ? followingRows : followingRows.slice(0, nextResource);
        embeddedRuntimeVersion = section
          .find((line) => line.includes('(string8)') || line.includes('(string)'))
          ?.match(/"([^"]+)"/)?.[1] ?? '';
      } else {
        embeddedRuntimeVersion = '';
      }
    }
  }
}
record(
  'APK Expo Updates runtime version',
  Boolean(embeddedRuntimeVersion) && embeddedRuntimeVersion === expectedVersion,
  `actual=${embeddedRuntimeVersion || '<unavailable>'}; expected=${expectedVersion || '<unavailable>'}${runtimeReadError ? `; ${runtimeReadError}` : ''}`,
);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `\n## APK verification\n\n${checks.join('\n')}\n`,
    'utf8',
  );
}

if (failed) process.exitCode = 1;
