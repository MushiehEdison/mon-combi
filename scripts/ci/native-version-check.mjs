const NON_NATIVE_CONFIG_KEYS = new Set(['version', 'description', 'owner', 'web', '_internal']);
const NATIVE_DIRECTORIES = /^(?:android|ios|plugins)\//;
const PACKAGE_NATIVE_FIELDS = ['dependencies', 'overrides'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function equal(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => equal(value, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;

  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
}

function collectDifferences(before, after, field, changes) {
  if (equal(before, after)) return;
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    for (const key of keys) {
      collectDifferences(before[key], after[key], `${field}.${key}`, changes);
    }
    return;
  }
  changes.push(field);
}

function expoConfig(config) {
  return isRecord(config?.expo) ? config.expo : config ?? {};
}

function nativeConfigProjection(config) {
  return Object.fromEntries(
    Object.entries(expoConfig(config)).filter(([key]) => !NON_NATIVE_CONFIG_KEYS.has(key)),
  );
}

export function evaluateNativeVersionChange({
  basePackage,
  headPackage,
  baseExpoConfig,
  headExpoConfig,
  changedPaths = [],
}) {
  const nativeChanges = [];
  for (const field of PACKAGE_NATIVE_FIELDS) {
    collectDifferences(
      basePackage?.[field] ?? {},
      headPackage?.[field] ?? {},
      `package.json ${field}`,
      nativeChanges,
    );
  }

  collectDifferences(
    nativeConfigProjection(baseExpoConfig),
    nativeConfigProjection(headExpoConfig),
    'Expo config',
    nativeChanges,
  );

  for (const filePath of changedPaths) {
    if (NATIVE_DIRECTORIES.test(filePath)) nativeChanges.push(`native file ${filePath}`);
  }

  const previousVersion = expoConfig(baseExpoConfig)?.version;
  const currentVersion = expoConfig(headExpoConfig)?.version;
  const versionBumped = Boolean(previousVersion && currentVersion && previousVersion !== currentVersion);
  const uniqueChanges = [...new Set(nativeChanges)];

  return {
    nativeChanges: uniqueChanges,
    previousVersion,
    currentVersion,
    versionBumped,
    passed: uniqueChanges.length === 0 || versionBumped,
  };
}
