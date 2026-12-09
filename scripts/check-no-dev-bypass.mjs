import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const variablePattern = /(?:^|\s|-)\s*EXPO_PUBLIC_DEV_BYPASS_AUTH\s*[:=]\s*(['"]?)true\1(?=\s|#|$)/m;
const devRouteKeyVariable = 'EXPO_PUBLIC_DEV_ORS_KEY';
const violations = [];

function isEnabled(content) {
  return content.split(/\r?\n/).some((line) => {
    const uncommented = line.replace(/\s+#.*$/, '').trim();
    return variablePattern.test(uncommented);
  });
}

function declaresDevRouteKey(content) {
  return content.split(/\r?\n/).some((line) => {
    const uncommented = line.replace(/\s+#.*$/, '').trim();
    if (uncommented.startsWith('#')) return false;
    return new RegExp(`\\b${devRouteKeyVariable}\\b`).test(uncommented);
  });
}

function visitAll(directory, accept) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!['.git', 'node_modules', '.expo', 'dist', 'build'].includes(entry.name)) visitAll(path, accept);
    } else if (accept(entry.name, path)) {
      violations.push(path.slice(root.length + 1));
    }
  }
}

const isDeploymentEnv = (name) => {
  if (!/^\.env(?:\..+)?$/.test(name) || name === '.env.example') return false;
  return /(?:^|[._-])(?:production|preview)(?:$|[._-])/i.test(name.slice(5));
};

visitAll(root, (name, path) => {
  if (!isDeploymentEnv(name)) return false;
  const contents = readFileSync(path, 'utf8');
  if (isEnabled(contents)) violations.push(`${path.slice(root.length + 1)} enables EXPO_PUBLIC_DEV_BYPASS_AUTH`);
  if (declaresDevRouteKey(contents)) violations.push(`${path.slice(root.length + 1)} declares ${devRouteKeyVariable}`);
  return false;
});

const easPath = join(root, 'eas.json');
const eas = JSON.parse(readFileSync(easPath, 'utf8'));
for (const sectionName of ['build', 'submit']) {
  const profiles = eas[sectionName] ?? {};
  function resolveProfileEnv(profileName, visited = new Set()) {
    if (visited.has(profileName)) throw new Error(`Circular EAS profile inheritance at "${profileName}".`);
    const profile = profiles[profileName];
    if (!profile) return {};
    const nextVisited = new Set(visited).add(profileName);
    const inherited = typeof profile.extends === 'string'
      ? resolveProfileEnv(profile.extends, nextVisited)
      : {};
    return { ...inherited, ...(profile.env ?? {}) };
  }
  for (const profileName of Object.keys(profiles).filter((name) => /^(?:production|preview)(?:-|$)/i.test(name))) {
    const env = resolveProfileEnv(profileName);
    if (env.EXPO_PUBLIC_DEV_BYPASS_AUTH === 'true' || env.EXPO_PUBLIC_DEV_BYPASS_AUTH === true) {
      violations.push(`eas.json ${sectionName}.${profileName}.env`);
    }
    if (Object.hasOwn(env, devRouteKeyVariable)) {
      violations.push(`eas.json ${sectionName}.${profileName}.env declares ${devRouteKeyVariable}`);
    }
  }
}

visitAll(join(root, '.github', 'workflows'), (name, path) => {
  if (!/\.(?:yml|yaml)$/i.test(name)) return false;
  const contents = readFileSync(path, 'utf8');
  if (isEnabled(contents)) violations.push(`${path.slice(root.length + 1)} enables EXPO_PUBLIC_DEV_BYPASS_AUTH`);
  if (declaresDevRouteKey(contents)) violations.push(`${path.slice(root.length + 1)} declares ${devRouteKeyVariable}`);
  return false;
});

if (violations.length) {
  console.error('Development auth bypass must not be enabled in production or preview configuration:');
  for (const violation of [...new Set(violations)]) console.error(`- ${violation}`);
  process.exitCode = 1;
} else {
  console.log('Production and preview configurations do not enable the development auth bypass.');
}
