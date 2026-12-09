import { readFile } from 'node:fs/promises';

const envText = await readFile(new URL('../.env', import.meta.url), 'utf8');
const keyLine = envText.split(/\r?\n/).find((line) => /^\s*(?:export\s+)?EXPO_PUBLIC_MAPTILER_KEY\s*=/.test(line));
const keyValue = keyLine?.replace(/^\s*(?:export\s+)?EXPO_PUBLIC_MAPTILER_KEY\s*=\s*/, '').trim();
const key = keyValue?.replace(/^(['"])(.*)\1$/, '$2').replace(/\s+#.*$/, '');

if (!key) {
  console.log('EXPO_PUBLIC_MAPTILER_KEY: missing or empty in .env');
  process.exitCode = 1;
} else {
  const styles = [
    { id: 'dataviz-v4-light', label: 'previous light style' },
    { id: 'dataviz-v4-dark', label: 'previous dark style' },
    { id: 'streets-v2', label: 'selected light style' },
    { id: 'streets-v2-dark', label: 'selected dark style' },
  ];
  const origin = 'http://localhost:8081';

  function safeUrl(value) {
    try {
      const url = new URL(value);
      if (url.searchParams.has('key')) url.searchParams.set('key', '[redacted]');
      return url.toString();
    } catch {
      return value.replaceAll(key, '[redacted]');
    }
  }

  async function request(label, url, requestOrigin) {
    const headers = requestOrigin ? { Origin: requestOrigin } : {};
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      console.log(`${label} | ${safeUrl(url)} | ${requestOrigin ? `Origin: ${requestOrigin}` : 'no Origin'} | HTTP ${response.status}`);
      if (!response.ok) process.exitCode = 1;
      return response;
    } catch (error) {
      console.log(`${label} | ${safeUrl(url)} | ${requestOrigin ? `Origin: ${requestOrigin}` : 'no Origin'} | NETWORK_ERROR (${error?.name ?? 'Error'})`);
      process.exitCode = 1;
      return null;
    }
  }

  for (const { id, label } of styles) {
    const styleUrl = new URL(`https://api.maptiler.com/maps/${id}/style.json`);
    styleUrl.searchParams.set('key', key);
    const styledUrl = styleUrl.toString();
    const styleResponse = await request(`${label} style.json`, styledUrl, origin);
    await request(`${label} style.json`, styledUrl, null);
    if (!styleResponse?.ok) continue;

    let style;
    try {
      style = await styleResponse.json();
    } catch {
      console.log(`${label} style.json | invalid JSON response`);
      process.exitCode = 1;
      continue;
    }

    for (const [sourceId, source] of Object.entries(style.sources ?? {})) {
      if (typeof source.url !== 'string') {
        const detail = Array.isArray(source.tiles) && source.tiles.length > 0
          ? `inline tiles (${source.tiles.length})`
          : 'no TileJSON URL (attribution-only source)';
        console.log(`${label} source ${sourceId} | ${detail}`);
        continue;
      }

      const tileJsonUrl = new URL(source.url);
      tileJsonUrl.searchParams.set('key', key);
      await request(`${label} source ${sourceId} TileJSON`, tileJsonUrl.toString(), origin);
    }
  }
}
