function parseQuotedString(raw) {
  const quote = raw[0];
  if (quote !== '"' && quote !== "'") return '';

  let value = '';
  for (let index = 1; index < raw.length; index += 1) {
    const character = raw[index];
    if (character === quote) {
      return value;
    }
    if (character !== '\\') {
      value += character;
      continue;
    }

    const escaped = raw[index + 1];
    if (escaped === undefined) return '';
    if (escaped === 'u' && /^[0-9a-f]{4}$/i.test(raw.slice(index + 2, index + 6))) {
      value += String.fromCharCode(Number.parseInt(raw.slice(index + 2, index + 6), 16));
      index += 5;
      continue;
    }
    value += ({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' })[escaped] ?? escaped;
    index += 1;
  }
  return '';
}

export function resolveStringResource(reference, resourcesDump) {
  const resourceName = reference.match(/^(?:@(?:\+)?(?:(?:[\w.]+):)?)?string\/([\w.]+)/i)?.[1] ?? '';
  const resourceId = reference.match(/^@?(0x[0-9a-f]+)/i)?.[1] ?? '';
  if (!resourceName && !resourceId) return '';

  const rows = resourcesDump.split(/\r?\n/);
  const resourceHeader = resourceId
    ? rows.findIndex((line) => {
      const id = line.match(/^\s*resource\s+(0x[0-9a-f]+)\b/i)?.[1];
      return id?.toLowerCase() === resourceId.toLowerCase();
    })
    : rows.findIndex((line) => new RegExp(
      `(?:^|[\\s:])(?:string/)?${resourceName}\\b`,
      'i',
    ).test(line));
  if (resourceHeader < 0) return '';

  for (let index = resourceHeader + 1; index < rows.length; index += 1) {
    const line = rows[index];
    if (/^\s*resource\s+/i.test(line)) break;
    const defaultValue = line.match(/^\s*\(\s*\)\s+("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/);
    if (defaultValue) return parseQuotedString(defaultValue[1]);
  }

  let hasConfig = false;
  let isDefaultConfig = true;
  for (let index = resourceHeader + 1; index < rows.length; index += 1) {
    const line = rows[index];
    if (/^\s*resource\s+/i.test(line)) break;

    const config = line.match(/\bconfig\s+\(([^)]+)\)/i);
    if (config) {
      hasConfig = true;
      isDefaultConfig = config[1].trim().toLowerCase() === 'default';
      continue;
    }
    if (hasConfig && !isDefaultConfig) continue;

    const value = line.match(/\((?:string(?:8)?|typedvalue)\)\s*(.*)$/i)?.[1] ?? '';
    const parsed = parseQuotedString(value);
    if (parsed || value.trim() === '""' || value.trim() === "''") return parsed;
  }
  return '';
}

export function parseApkanalyzerResourceValue(output) {
  const value = output.trim();
  if (!value) return '';

  if (/^(?:@(?:0x|string\/)|0x[0-9a-f]+$|.*\b(?:error|failed|not found|unavailable)\b)/i.test(value)) {
    return '';
  }

  const normalized = value
    .replace(/^(?:string\/)?expo_runtime_version\s*[:=]\s*/i, '')
    .replace(/^(?:resource\s+)?value(?:\s+for\s+resource)?\s*[:=]\s*/i, '')
    .trim();
  const quotedValue = normalized.match(/^(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*')$/);
  if (quotedValue) return parseQuotedString(normalized);

  const labeledValue = normalized.match(/^(?:resource\s+)?value(?:\s+for\s+resource)?\s*[:=]\s*(.+)$/i);
  if (labeledValue) {
    const labeled = labeledValue[1].trim();
    return /^(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*')$/.test(labeled)
      ? parseQuotedString(labeled)
      : labeled;
  }

  return normalized;
}
