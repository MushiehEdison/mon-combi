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

function parseAaptAttribute(line, attribute) {
  const raw = line.match(new RegExp(`\\bandroid:${attribute}\\b[^=]*=\\s*(.*)$`))?.[1]?.trim() ?? '';
  const rawStart = raw.indexOf('(Raw: "');
  if (rawStart >= 0) {
    const valueStart = rawStart + '(Raw: "'.length;
    const valueEnd = raw.lastIndexOf('")');
    if (valueEnd >= valueStart) return raw.slice(valueStart, valueEnd);
  }

  const withoutRaw = raw.replace(/\s+\(Raw:.*$/, '').trim();
  if (withoutRaw.startsWith('"') || withoutRaw.startsWith("'")) {
    return parseQuotedString(withoutRaw);
  }
  return withoutRaw.split(/[\s(]/, 1)[0] ?? '';
}

export function parseAaptManifestMetadata(manifestDump) {
  const rows = manifestDump.split(/\r?\n/);
  const metadata = new Map();
  const blocks = [];

  for (let index = 0; index < rows.length; index += 1) {
    const element = rows[index].match(/^(\s*)E:\s*meta-data\b/);
    if (!element) continue;

    const elementIndent = element[1].length;
    let end = index + 1;
    while (end < rows.length) {
      const nextElement = rows[end].match(/^(\s*)E:/);
      if (nextElement && nextElement[1].length <= elementIndent) break;
      end += 1;
    }

    const lines = rows.slice(index, end);
    const attributes = lines.slice(1);
    const nameLine = attributes.find((line) => line.includes('android:name'));
    const valueLine = attributes.find((line) => line.includes('android:value'));
    const name = parseAaptAttribute(nameLine ?? '', 'name');
    const value = parseAaptAttribute(valueLine ?? '', 'value');
    if (name) metadata.set(name, value);
    blocks.push({ name, lines });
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

export function parseApkanalyzerManifestMetadata(manifestXml) {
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

export function extractExpoChannelName(requestHeaders) {
  const candidates = [requestHeaders, requestHeaders.replace(/\\"/g, '"')];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const channel = parsed?.['expo-channel-name'];
      if (typeof channel === 'string') return channel;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  return '';
}
