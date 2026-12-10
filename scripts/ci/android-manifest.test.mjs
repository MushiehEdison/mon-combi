import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractExpoChannelName, parseAaptManifestMetadata } from './android-manifest.mjs';
import {
  parseApkanalyzerResourceValue,
  resolveStringResource,
} from './android-resources.mjs';

const manifestDump = fs.readFileSync(new URL('./fixtures/android-manifest.txt', import.meta.url), 'utf8');
const resourcesDump = fs.readFileSync(new URL('./fixtures/android-resources.txt', import.meta.url), 'utf8');
const runtimeResourceDump = fs.readFileSync(new URL('./fixtures/android-runtime-resource.txt', import.meta.url), 'utf8');

describe('Android manifest and resource parsing', () => {
  it('resolves Expo runtime version resources and reads update metadata', () => {
    const { metadata, blocks } = parseAaptManifestMetadata(manifestDump);
    const runtimeReference = metadata.get('expo.modules.updates.EXPO_RUNTIME_VERSION');
    const requestHeaders = metadata.get('expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY');

    expect(resolveStringResource(runtimeReference, resourcesDump)).toBe('1.0.1');
    expect(metadata.get('expo.modules.updates.EXPO_UPDATE_URL'))
      .toBe('https://u.expo.dev/91b12f4a-6342-4dfe-9f53-ba87c251700e');
    expect(extractExpoChannelName(requestHeaders)).toBe('production');
    expect(blocks.find(({ name }) => name === 'expo.modules.updates.EXPO_RUNTIME_VERSION').lines)
      .toContain('    A: android:value(0x01010024)=@0x7f120077 (Raw: @0x7f120077)');
  });

  it('uses the default string-resource configuration', () => {
    const localizedResources = `resource 0x7f120077 com.moncombi.app:string/expo_runtime_version
  config (fr):
    (string8) "1.0.0"
  config (default):
    (string8) "1.0.1"`;

    expect(resolveStringResource('@0x7f120077', localizedResources)).toBe('1.0.1');
  });

  it('resolves the runtime string by its exact id from the aapt2 dump format', () => {
    expect(resolveStringResource('@0x7F120077', runtimeResourceDump)).toBe('1.0.1');
  });

  it('returns no value when the exact runtime resource id is missing', () => {
    expect(resolveStringResource('@0x7f12007c', runtimeResourceDump)).toBe('');
  });

  it('resolves a resource by its string name and parses apkanalyzer output', () => {
    expect(resolveStringResource('string/expo_runtime_version', resourcesDump)).toBe('1.0.1');
    expect(parseApkanalyzerResourceValue('"1.0.1"\n')).toBe('1.0.1');
    expect(parseApkanalyzerResourceValue('1.0.1\n')).toBe('1.0.1');
    expect(parseApkanalyzerResourceValue('Resource not found')).toBe('');
  });

  it('reads metadata attributes regardless of their order', () => {
    const { metadata } = parseAaptManifestMetadata(`E: meta-data (line=1)
  A: android:value(0x01010024)="1.0.1" (Raw: "1.0.1")
  A: android:name(0x01010003)="expo.modules.updates.EXPO_RUNTIME_VERSION" (Raw: "expo.modules.updates.EXPO_RUNTIME_VERSION")`);

    expect(metadata.get('expo.modules.updates.EXPO_RUNTIME_VERSION')).toBe('1.0.1');
  });
});
