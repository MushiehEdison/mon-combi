import { execFileSync } from 'node:child_process';

const [apkPath, publishedRuntimeVersion] = process.argv.slice(2);
if (!apkPath || !publishedRuntimeVersion) {
  throw new Error('Usage: node scripts/check-apk-runtime.mjs <apk-path> <published-runtime-version>');
}

const aapt = process.env.AAPT || 'aapt';
const manifest = execFileSync(aapt, ['dump', 'xmltree', apkPath, 'AndroidManifest.xml'], { encoding: 'utf8' });
const rows = manifest.split(/\r?\n/);
const nameIndex = rows.findIndex((line) => line.includes('expo.modules.updates.EXPO_RUNTIME_VERSION'));
if (nameIndex < 0) throw new Error('APK has no embedded Expo Updates runtime version.');
const valueRow = rows.slice(nameIndex + 1, nameIndex + 4).find((line) => line.includes('android:value'));
const manifestValue = valueRow?.match(/android:value[^=]*=(?:"([^"]+)"|(\S+))/);
let embeddedRuntimeVersion = manifestValue?.[1] ?? manifestValue?.[2];
if (embeddedRuntimeVersion?.startsWith('@') || embeddedRuntimeVersion?.startsWith('0x')) {
  const resources = execFileSync(aapt, ['dump', 'resources', apkPath], { encoding: 'utf8' });
  const resourceRows = resources.split(/\r?\n/);
  const resourceIndex = resourceRows.findIndex((line) => line.includes(':string/expo_runtime_version:'));
  if (resourceIndex >= 0) {
    const followingRows = resourceRows.slice(resourceIndex + 1);
    const nextResource = followingRows.findIndex((line) => /^\s*resource\s/.test(line));
    const section = nextResource < 0 ? followingRows : followingRows.slice(0, nextResource);
    embeddedRuntimeVersion = section
      .find((line) => line.includes('(string8)') || line.includes('(string)'))
      ?.match(/"([^"]+)"/)?.[1];
  } else {
    embeddedRuntimeVersion = undefined;
  }
}
if (!embeddedRuntimeVersion) throw new Error('Could not read the APK Expo Updates runtime version.');

console.log(`APK embedded runtime version: ${embeddedRuntimeVersion}`);
console.log(`Expo Update publish runtime version: ${publishedRuntimeVersion}`);
if (embeddedRuntimeVersion !== publishedRuntimeVersion) {
  throw new Error('APK runtime version does not match the Expo Update publish runtime version.');
}
