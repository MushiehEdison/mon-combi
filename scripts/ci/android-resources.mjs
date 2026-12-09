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

export function resolveStringResource(reference, resourcesDump) {
  const resourceName = reference.match(/^@(?:\+)?(?:(?:[\w.]+):)?string\/([\w.]+)/i)?.[1] ?? '';
  const resourceId = reference.match(/^@?(0x[0-9a-f]+)/i)?.[1] ?? '';
  if (!resourceName && !resourceId) return '';

  const rows = resourcesDump.split(/\r?\n/);
  const resourceHeader = rows.findIndex((line) => (
    (resourceId && new RegExp(`\\bresource\\s+${resourceId}\\b`, 'i').test(line))
    || (resourceName && new RegExp(`(?:^|[\\s:])string/${resourceName}\\b`, 'i').test(line))
  ));
  if (resourceHeader < 0) return '';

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

    const value = line.match(/\(string(?:8)?\)\s*(.*)$/i)?.[1] ?? '';
    const parsed = parseQuotedString(value);
    if (parsed) return parsed;
  }
  return '';
}
