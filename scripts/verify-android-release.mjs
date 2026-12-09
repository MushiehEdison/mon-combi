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
  return value.replace(/[:\s-]/g, '').toLowerCase();
}

function outputLines(result) {
  return `${result.stdout}\n${result.stderr}`.split(/\r?\n/);
}

function parseApkFingerprint(result) {
  const digestMarker = /\bcertificate\b.*?\bSHA\s*[-:]?\s*256\b.*?\bdigest\s*[:=]\s*/i;
  for (const line of outputLines(result)) {
    const marker = line.match(digestMarker);
    if (!marker) continue;

    const rawDigest = line.slice(marker.index + marker[0].length).match(/^[0-9a-fA-F:\s-]+/)?.[0] ?? '';
    const fingerprint = normalizeFingerprint(rawDigest);
    if (/^[0-9a-f]{64}$/.test(fingerprint)) return fingerprint;
  }
  return '';
}

function parseXmlAttribute(line, attribute) {
  const raw = line.match(new RegExp(`\\bandroid:${attribute}\\b[^=]*=\\s*(.*)$`))?.[1]?.trim() ?? '';
  return raw.match(/^["']([^"']*)["']/)?.[1] ?? raw.split(/[\s(]/, 1)[0] ?? '';
}

function parseRuntimeVersion(manifestRows) {
  for (let index = 0; index < manifestRows.length; index += 1) {
    const element = manifestRows[index].match(/^(\s*)E:\s*meta-data\b/);
    if (!element) continue;

    const elementIndent = element[1].length;
    let end = index + 1;
    while (end < manifestRows.length) {
      const nextElement = manifestRows[end].match(/^(\s*)E:/);
      if (nextElement && nextElement[1].length <= elementIndent) break;
      end += 1;
    }

    const rows = manifestRows.slice(index + 1, end);
    const nameRow = rows.find((line) => line.includes('android:name'));
    if (parseXmlAttribute(nameRow ?? '', 'name') !== 'expo.modules.updates.EXPO_RUNTIME_VERSION') continue;

    const valueRow = rows.find((line) => line.includes('android:value'));
    return parseXmlAttribute(valueRow ?? '', 'value');
  }
  return '';
}

function resolveStringResource(reference, resourcesRows) {
  const resourceName = reference.match(/^@(?:\+)?(?:(?:[\w.]+):)?string\/([\w.]+)/i)?.[1] ?? '';
  const resourceId = reference.match(/^@?(0x[0-9a-f]+)/i)?.[1] ?? '';
  if (!resourceName && !resourceId) return '';

  const resourceHeader = resourcesRows.findIndex((line) => (
    (resourceId && new RegExp(`\\bresource\\s+${resourceId}\\b`, 'i').test(line))
    || (resourceName && new RegExp(`(?:^|[\\s:])string/${resourceName}\\b`, 'i').test(line))
  ));
  if (resourceHeader < 0) return '';

  const section = [];
  for (let index = resourceHeader; index < resourcesRows.length; index += 1) {
    if (index > resourceHeader && /^\s*resource\s+/i.test(resourcesRows[index])) break;
    section.push(resourcesRows[index]);
  }
  for (const line of section) {
    if (!/\(string(?:8)?\)/i.test(line)) continue;
    const quotedValue = line.match(/["']([^"']*)["']/)?.[1];
    if (quotedValue) return quotedValue;
  }
  return '';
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
const apkFingerprint = parseApkFingerprint(apkSignerOutput);
if (!apkFingerprint) {
  const certificateLines = outputLines(apkSignerOutput).filter((line) => /certificate/i.test(line));
  console.log('apksigner output lines containing "certificate":');
  console.log(certificateLines.length ? certificateLines.join('\n') : '<none>');
}
record(
  'APK signer certificate fingerprint extraction',
  apkSignerOutput.status === 0 && Boolean(apkFingerprint),
  `${exitDescription(apkSignerOutput)}; SHA-256=${apkFingerprint || '<unavailable>'}`,
);
const normalizedKeystoreFingerprint = normalizeFingerprint(keystoreFingerprint);
const normalizedApkFingerprint = apkFingerprint;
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
const manifestOutputs = [];
let manifestResult = runTool(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', '--values', apkPath]);
manifestOutputs.push(...outputLines(manifestResult));
if (manifestResult.status !== 0) {
  runtimeReadError = `aapt2 ${exitDescription(manifestResult)}`;
  manifestResult = runTool(aapt, ['dump', 'xmltree', '--values', apkPath, 'AndroidManifest.xml']);
  manifestOutputs.push(...outputLines(manifestResult));
}
embeddedRuntimeVersion = parseRuntimeVersion(manifestResult.stdout.split(/\r?\n/));
if (!embeddedRuntimeVersion && manifestResult.status === 0) {
  const aaptManifestResult = runTool(aapt, ['dump', 'xmltree', '--values', apkPath, 'AndroidManifest.xml']);
  manifestOutputs.push(...outputLines(aaptManifestResult));
  if (aaptManifestResult.status === 0) {
    manifestResult = aaptManifestResult;
    embeddedRuntimeVersion = parseRuntimeVersion(manifestResult.stdout.split(/\r?\n/));
  } else {
    runtimeReadError = `aapt ${exitDescription(aaptManifestResult)}`;
  }
}
if (embeddedRuntimeVersion.startsWith('@') || /^0x[0-9a-f]+$/i.test(embeddedRuntimeVersion)) {
  let resourcesResult = runTool(aapt2, ['dump', 'resources', apkPath]);
  if (resourcesResult.status !== 0) resourcesResult = runTool(aapt, ['dump', 'resources', apkPath]);
  if (resourcesResult.status !== 0) {
    runtimeReadError = `resource dump ${exitDescription(resourcesResult)}`;
    embeddedRuntimeVersion = '';
  } else {
    embeddedRuntimeVersion = resolveStringResource(
      embeddedRuntimeVersion,
      resourcesResult.stdout.split(/\r?\n/),
    );
  }
}
if (manifestResult.status !== 0) {
  runtimeReadError = runtimeReadError || `manifest dump ${exitDescription(manifestResult)}`;
}
if (!embeddedRuntimeVersion) {
  const runtimeLines = manifestOutputs.filter((line) => /expo\.modules\.updates/i.test(line));
  console.log('Manifest output lines mentioning "expo.modules.updates":');
  console.log(runtimeLines.length ? runtimeLines.join('\n') : '<none>');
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
