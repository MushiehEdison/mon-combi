import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

function parseEnv(contents) {
  const values = new Map();
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    values.set(match[1], value);
  }
  return values;
}

const env = parseEnv(await readFile(resolve(process.cwd(), '.env'), 'utf8'));
const url = env.get('EXPO_PUBLIC_SUPABASE_URL');
const publishableKey = env.get('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
  ?? env.get('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const token = process.env.ROUTE_ACCESS_TOKEN;
if (!url || !publishableKey || !token) {
  console.error('Configure les variables Supabase dans .env et passe ROUTE_ACCESS_TOKEN dans l’environnement.');
  process.exit(1);
}

const coordinates = [
  { latitude: 4.051, longitude: 9.767 },
  { latitude: 4.049, longitude: 9.694 },
  { latitude: 3.866, longitude: 11.518 },
];

try {
  const response = await fetch(`${url.replace(/\/+$/, '')}/functions/v1/route`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: publishableKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ coordinates, mode: 'driving' }),
  });
  let result = null;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  const route = result && typeof result === 'object' && Array.isArray(result.coordinates) ? result : null;
  console.log(`HTTP status: ${response.status}`);
  console.log(`Distance: ${typeof route?.distanceMeters === 'number' ? `${Math.round(route.distanceMeters)} m` : 'indisponible'}`);
  console.log(`Durée: ${typeof route?.durationSeconds === 'number' ? `${Math.round(route.durationSeconds)} s` : 'indisponible'}`);
  console.log(`Points de géométrie: ${route?.coordinates.length ?? 0}`);
  console.log(`Étapes: ${Array.isArray(route?.steps) ? route.steps.length : 0}`);
} catch {
  console.log('HTTP status: échec de connexion');
  console.log('Distance: indisponible');
  console.log('Durée: indisponible');
  console.log('Points de géométrie: 0');
  console.log('Étapes: 0');
}
