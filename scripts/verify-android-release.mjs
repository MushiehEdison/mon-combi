import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractExpoChannelName,
  parseAaptManifestMetadata,
  parseApkanalyzerManifestMetadata,
} from './ci/android-manifest.mjs';
import {
  parseApkanalyzerResourceValue,
  resolveStringResource,
} from './ci/android-resources.mjs';
import expoUpdatesChannel from './ci/expo-updates-channel.cjs';

const apkPath = process.argv[2] ?? '';
const expectedVersion = process.env.APP_VERSION ?? '';
const expectedVersionCode = process.env.EXPECTED_VERSION_CODE ?? '';
const expectedChannel = expoUpdatesChannel.resolveExpoUpdatesChannel();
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

function findExecutableOnPath(name) {
  for (const directory of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!directory) continue;
    const candidate = path.join(directory, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Continue searching PATH.
    }
  }
  return '';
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
const apkanalyzerCandidates = [
  ...cmdlineToolDirectories,
  cmdlineToolsRoot ? path.join(cmdlineToolsRoot, 'latest', 'bin', 'apkanalyzer') : '',
];
const apkanalyzer = apkanalyzerCandidates.find((tool) => {
  if (!tool) return false;
  try {
    fs.accessSync(tool, fs.constants.X_OK);
    return fs.statSync(tool).isFile();
  } catch {
    return false;
  }
}) ?? findExecutableOnPath('apkanalyzer');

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
  const parsedManifest = parseAaptManifestMetadata(aapt2ManifestResult.stdout);
  mergeManifestMetadata(parsedManifest.metadata);
  manifestMetadataBlocks.push(...parsedManifest.blocks);
} else {
  reportToolFailure('aapt2 manifest dump', aapt2ManifestResult);
}

if (!manifestMetadata.get(runtimeMetadataName)) {
  const aaptManifestResult = runTool(aapt, ['dump', 'xmltree', apkPath, 'AndroidManifest.xml']);
  if (aaptManifestResult.status === 0) {
    manifestDumpSucceeded = true;
    const parsedManifest = parseAaptManifestMetadata(aaptManifestResult.stdout);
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
const resourceAttempts = [];
const resourceDumps = [];
const runtimeResourceReference = manifestMetadata.get(runtimeMetadataName) ?? '';
const runtimeIsResource = runtimeResourceReference.startsWith('@')
  || /^0x[0-9a-f]+$/i.test(runtimeResourceReference);
let apkanalyzerRuntimeVersion = '';

function runResourceCommand(tool, args, label) {
  const command = JSON.stringify([tool, ...args]);
  const result = runTool(tool, args);
  resourceAttempts.push({ label, command, result });
  return result;
}

if (runtimeIsResource) {
  const analyzerArgs = [
    'resources',
    'value',
    '--config',
    'default',
    apkPath,
    'string/expo_runtime_version',
  ];
  if (apkanalyzer) {
    const result = runResourceCommand(apkanalyzer, analyzerArgs, 'apkanalyzer resource value');
    if (result.status === 0) apkanalyzerRuntimeVersion = parseApkanalyzerResourceValue(result.stdout);
  } else {
    resourceAttempts.push({
      label: 'apkanalyzer resource value',
      command: JSON.stringify(['apkanalyzer', ...analyzerArgs]),
      result: { status: null, stdout: '', stderr: 'apkanalyzer is not available on PATH or in cmdline-tools', error: 'unavailable' },
    });
  }
}

const otherReferencedMetadata = referencedMetadata.filter((name) => name !== runtimeMetadataName);
if ((runtimeIsResource && !apkanalyzerRuntimeVersion) || otherReferencedMetadata.length) {
  const aapt2Args = ['dump', 'resources', apkPath];
  const aapt2Resources = runResourceCommand(aapt2, aapt2Args, 'aapt2 resource dump');
  if (aapt2Resources.status === 0) resourceDumps.push(aapt2Resources.stdout);
  else reportToolFailure('aapt2 resource dump', aapt2Resources);

  const canResolveFromDump = (dump) => (
    (runtimeIsResource && (
      resolveStringResource(runtimeResourceReference, dump)
      || resolveStringResource('string/expo_runtime_version', dump)
    ))
    || otherReferencedMetadata.some((name) => resolveStringResource(manifestMetadata.get(name) ?? '', dump))
  );
  if (!resourceDumps.some(canResolveFromDump)) {
    const aaptArgs = ['dump', 'resources', apkPath];
    const aaptResources = runResourceCommand(aapt, aaptArgs, 'aapt resource dump');
    if (aaptResources.status === 0) resourceDumps.push(aaptResources.stdout);
    else reportToolFailure('aapt resource dump', aaptResources);
  }
}

function readMetadataValue(name) {
  const value = manifestMetadata.get(name) ?? '';
  if (!value) return '';
  if (!value.startsWith('@') && !/^0x[0-9a-f]+$/i.test(value)) return value;
  if (name === runtimeMetadataName && apkanalyzerRuntimeVersion) return apkanalyzerRuntimeVersion;
  for (const resourcesDump of resourceDumps) {
    const resolved = resolveStringResource(value, resourcesDump);
    if (resolved) return resolved;
    if (name === runtimeMetadataName) {
      const byName = resolveStringResource('string/expo_runtime_version', resourcesDump);
      if (byName) return byName;
    }
  }
  return '';
}

const embeddedRuntimeVersion = readMetadataValue(runtimeMetadataName);
const updateUrl = readMetadataValue(updateUrlMetadataName);
const requestHeaders = readMetadataValue(requestHeadersMetadataName);
const channelName = extractExpoChannelName(requestHeaders);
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
  if (runtimeMetadataPresent && runtimeIsResource) {
    console.log('Runtime resource resolution diagnostics:');
    for (const { label, command, result } of resourceAttempts) {
      console.log(`${label} command argv: ${command}`);
      console.log(`${label} exit: ${exitDescription(result)}`);
      console.log(`${label} stderr:`);
      console.log(result.stderr.trim() || '<empty>');
    }

    const resourceId = runtimeResourceReference.match(/0x[0-9a-f]+/i)?.[0] ?? '';
    const diagnosticDump = resourceDumps.find((dump) => (
      resourceId
        ? dump.toLowerCase().includes(resourceId.toLowerCase())
        : dump.toLowerCase().includes('expo_runtime_version')
    )) ?? resourceDumps.find((dump) => dump.trim()) ?? '';
    const diagnosticLines = diagnosticDump.split(/\r?\n/);
    const contextIndex = diagnosticLines.findIndex((line) => (
      resourceId
        ? line.toLowerCase().includes(resourceId.toLowerCase())
        : line.toLowerCase().includes('expo_runtime_version')
    ));
    console.log('Resource dump context (15 lines around the resource id):');
    if (contextIndex < 0) {
      console.log(diagnosticDump ? '<resource id not found in resources dump>' : '<no resources dump available>');
    } else {
      const first = Math.max(0, contextIndex - 7);
      const last = Math.min(diagnosticLines.length, contextIndex + 8);
      console.log(diagnosticLines.slice(first, last).join('\n'));
    }
  }
}
record(
  'APK Expo Updates runtime version',
  Boolean(embeddedRuntimeVersion) && embeddedRuntimeVersion === expectedVersion,
  runtimeDetails,
  { warningOnFailure: allowUnverifiedRuntime },
);
record(
  'APK Expo Updates channel',
  Boolean(channelName) && channelName === expectedChannel,
  `actual=${channelName || '<unavailable>'}; expected=${expectedChannel}`,
);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `\n## APK verification\n\n${checks.join('\n')}\n`,
    'utf8',
  );
}

if (failed) process.exitCode = 1;
