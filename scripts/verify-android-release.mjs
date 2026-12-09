import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const apkPath = process.argv[2] ?? '';
const expectedVersion = process.env.APP_VERSION ?? '';
const expectedVersionCode = process.env.EXPECTED_VERSION_CODE ?? '';
const androidHome = process.env.ANDROID_HOME ?? '';
const javaHome = process.env.JAVA_HOME ?? '';
const allowUnverifiedRuntime = process.env.ALLOW_UNVERIFIED_RUNTIME === 'true';
const checks = [];
let failed = false;

function record(label, passed, details, { warningOnFailure = false } = {}) {
  const status = passed ? 'PASS' : warningOnFailure ? 'WARN' : 'FAIL';
  const line = `${status}: ${label} | ${details}`;
  console.log(line);
  checks.push(`- **${label}: ${status}** — ${details}`);
  if (!passed && warningOnFailure) console.log(`::warning::${label} | ${details}`);
  if (!passed && !warningOnFailure) failed = true;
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

function parseQuotedString(raw) {
  const quote = raw[0];
  if (quote !== '"' && quote !== "'") return '';

  let value = '';
  let escaped = false;
  for (let index = 1; index < raw.length; index += 1) {
    const character = raw[index];
    if (escaped) {
      value += character;
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (character === quote) {
      return value;
    } else {
      value += character;
    }
  }
  return '';
}

function parseXmlAttribute(line, attribute) {
  const raw = line.match(new RegExp(`\\bandroid:${attribute}\\b[^=]*=\\s*(.*)$`))?.[1]?.trim() ?? '';
  if (raw.startsWith('"') || raw.startsWith("'")) return parseQuotedString(raw);
  return raw.split(/[\s(]/, 1)[0] ?? '';
}

function parseAaptManifestMetadata(manifestRows) {
  const metadata = new Map();
  const blocks = [];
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

    const block = manifestRows.slice(index, end);
    const rows = block.slice(1);
    const nameRow = rows.find((line) => line.includes('android:name'));
    const name = parseXmlAttribute(nameRow ?? '', 'name');
    const valueRow = rows.find((line) => line.includes('android:value'));
    if (name) metadata.set(name, parseXmlAttribute(valueRow ?? '', 'value'));
    blocks.push({ name, lines: block });
  }
  return { metadata, blocks };
}

function decodeXmlAttribute(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code) => {
    if (code[0] !== '#') {
      return {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
      }[code.toLowerCase()] ?? entity;
    }
    const numeric = code[1].toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(numeric) && numeric >= 0 && numeric <= 0x10ffff
      ? String.fromCodePoint(numeric)
      : entity;
  });
}

function parseApkanalyzerManifestMetadata(manifestXml) {
  const metadata = new Map();
  const blocks = [];
  for (const element of manifestXml.matchAll(/<meta-data\b([^>]*)\/?>/gi)) {
    const attributes = element[1];
    const name = attributes.match(/\bandroid:name\s*=\s*(["'])(.*?)\1/i)?.[2] ?? '';
    const value = attributes.match(/\bandroid:value\s*=\s*(["'])(.*?)\1/i)?.[2] ?? '';
    const decodedName = decodeXmlAttribute(name);
    if (decodedName) metadata.set(decodedName, decodeXmlAttribute(value));
    blocks.push({ name: decodedName, lines: element[0].split(/\r?\n/) });
  }
  return { metadata, blocks };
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
    const stringValue = line.match(/\(string(?:8)?\)\s*(.*)$/i)?.[1] ?? '';
    const quotedValue = parseQuotedString(stringValue);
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
const cmdlineToolsRoot = androidHome ? path.join(androidHome, 'cmdline-tools') : '';
const cmdlineToolDirectories = cmdlineToolsRoot && fs.existsSync(cmdlineToolsRoot)
  ? fs.readdirSync(cmdlineToolsRoot)
    .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }))
    .map((directory) => path.join(cmdlineToolsRoot, directory, 'bin', 'apkanalyzer'))
  : [];
const apkanalyzer = [
  ...cmdlineToolDirectories,
  cmdlineToolsRoot ? path.join(cmdlineToolsRoot, 'latest', 'bin', 'apkanalyzer') : '',
].find((tool) => tool && fs.existsSync(tool)) ?? 'apkanalyzer';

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

const runtimeMetadataName = 'expo.modules.updates.EXPO_RUNTIME_VERSION';
const updateUrlMetadataName = 'expo.modules.updates.EXPO_UPDATE_URL';
const requestHeadersMetadataName = 'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY';
const manifestMetadata = new Map();
const manifestMetadataBlocks = [];
const manifestErrors = [];
let manifestDumpSucceeded = false;

function mergeManifestMetadata(metadata) {
  for (const [name, value] of metadata) {
    if (!manifestMetadata.has(name) || !manifestMetadata.get(name)) manifestMetadata.set(name, value);
  }
}

function reportToolFailure(label, result) {
  console.log(`${label} failed (${exitDescription(result)}); stderr:`);
  console.log(result.stderr.trim() || '<empty>');
  if (result.stdout.trim()) {
    console.log(`${label} stdout:`);
    console.log(result.stdout.trim());
  }
  manifestErrors.push(`${label} ${exitDescription(result)}`);
}

const aapt2ManifestResult = runTool(aapt2, [
  'dump',
  'xmltree',
  '--file',
  'AndroidManifest.xml',
  apkPath,
]);
if (aapt2ManifestResult.status === 0) {
  manifestDumpSucceeded = true;
  const parsedManifest = parseAaptManifestMetadata(aapt2ManifestResult.stdout.split(/\r?\n/));
  mergeManifestMetadata(parsedManifest.metadata);
  manifestMetadataBlocks.push(...parsedManifest.blocks);
} else {
  reportToolFailure('aapt2 manifest dump', aapt2ManifestResult);
}

if (!manifestMetadata.get(runtimeMetadataName)) {
  const aaptManifestResult = runTool(aapt, ['dump', 'xmltree', apkPath, 'AndroidManifest.xml']);
  if (aaptManifestResult.status === 0) {
    manifestDumpSucceeded = true;
    const parsedManifest = parseAaptManifestMetadata(aaptManifestResult.stdout.split(/\r?\n/));
    mergeManifestMetadata(parsedManifest.metadata);
    manifestMetadataBlocks.push(...parsedManifest.blocks);
  } else {
    reportToolFailure('aapt manifest dump', aaptManifestResult);
  }
}

if (!manifestMetadata.get(runtimeMetadataName)) {
  const apkanalyzerResult = runTool(apkanalyzer, ['manifest', 'print', apkPath]);
  if (apkanalyzerResult.status === 0) {
    manifestDumpSucceeded = true;
    const parsedManifest = parseApkanalyzerManifestMetadata(apkanalyzerResult.stdout);
    mergeManifestMetadata(parsedManifest.metadata);
    manifestMetadataBlocks.push(...parsedManifest.blocks);
  } else {
    reportToolFailure('apkanalyzer manifest print', apkanalyzerResult);
  }
}

const referencedMetadata = [
  runtimeMetadataName,
  updateUrlMetadataName,
  requestHeadersMetadataName,
].filter((name) => {
  const value = manifestMetadata.get(name) ?? '';
  return value.startsWith('@') || /^0x[0-9a-f]+$/i.test(value);
});
let resourceRows = [];
if (referencedMetadata.length) {
  let resourcesResult = runTool(aapt2, ['dump', 'resources', apkPath]);
  if (resourcesResult.status !== 0) {
    reportToolFailure('aapt2 resource dump', resourcesResult);
    resourcesResult = runTool(aapt, ['dump', 'resources', apkPath]);
  }
  if (resourcesResult.status === 0) {
    resourceRows = resourcesResult.stdout.split(/\r?\n/);
  } else {
    reportToolFailure('aapt resource dump', resourcesResult);
  }
}

function readMetadataValue(name) {
  const value = manifestMetadata.get(name) ?? '';
  if (!value) return '';
  if (!value.startsWith('@') && !/^0x[0-9a-f]+$/i.test(value)) return value;
  return resolveStringResource(value, resourceRows);
}

const embeddedRuntimeVersion = readMetadataValue(runtimeMetadataName);
const updateUrl = readMetadataValue(updateUrlMetadataName);
const requestHeaders = readMetadataValue(requestHeadersMetadataName);
const normalizedRequestHeaders = requestHeaders.replace(/\\(["'])/g, '$1');
const channelName = normalizedRequestHeaders.match(/["']expo-channel-name["']\s*:\s*["']([^"']+)["']/i)?.[1] ?? '';
const runtimeMetadataPresent = manifestMetadata.has(runtimeMetadataName);
let runtimeDetails;
if (!runtimeMetadataPresent && manifestDumpSucceeded) {
  runtimeDetails = 'expo-updates is not configured in the APK: '
    + `${runtimeMetadataName} meta-data is missing`;
} else if (!runtimeMetadataPresent) {
  runtimeDetails = `Unable to read the compiled AndroidManifest.xml; ${manifestErrors.join('; ') || 'all manifest dump tools failed'}`;
} else if (!embeddedRuntimeVersion) {
  runtimeDetails = `${runtimeMetadataName} meta-data is present, but its value could not be read`;
} else {
  runtimeDetails = `actual=${embeddedRuntimeVersion}; expected=${expectedVersion || '<unavailable>'}`;
}
runtimeDetails += `; EXPO_UPDATE_URL=${updateUrl || '<not present/unreadable>'}`;
runtimeDetails += `; channel request header (UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY)=${requestHeaders || '<not present/unreadable>'}`;
runtimeDetails += `; expo-channel-name=${channelName || '<not present>'}`;
if (manifestErrors.length) runtimeDetails += `; ${manifestErrors.join('; ')}`;

if (!embeddedRuntimeVersion) {
  const updateMetadataBlocks = manifestMetadataBlocks.filter(({ name, lines }) => (
    name.startsWith('expo.modules.updates.')
    || lines.some((line) => /expo\.modules\.updates/i.test(line))
  ));
  console.log('Full expo-updates meta-data blocks (name and value lines):');
  console.log(
    updateMetadataBlocks.length
      ? updateMetadataBlocks.map(({ lines }) => lines.join('\n')).join('\n')
      : '<none>',
  );
}
record(
  'APK Expo Updates runtime version',
  Boolean(embeddedRuntimeVersion) && embeddedRuntimeVersion === expectedVersion,
  runtimeDetails,
  { warningOnFailure: allowUnverifiedRuntime },
);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `\n## APK verification\n\n${checks.join('\n')}\n`,
    'utf8',
  );
}

if (failed) process.exitCode = 1;
